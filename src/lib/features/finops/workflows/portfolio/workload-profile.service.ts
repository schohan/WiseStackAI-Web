import { type Db, ObjectId } from "mongodb";
import { STAGED_MODELS_COLLECTION, type ModelDocument } from "../../../model-registry/workflows/catalog/model-registry.schema";
import { PROJECTS_COLLECTION } from "../../../../modules/projects/project.schema";
import {
  type PricingSnapshot,
  type ProjectedCost,
  type UpsertWorkloadProfileInput,
  type WorkloadProfileDocument,
  type WorkloadScenario,
  WorkloadProfileValidationError,
} from "./cost-projection.schema";
import { projectCost } from "./cost-projection";
import { WorkloadProfileRepository } from "./workload-profile.repository";
import { requestsPerMonth } from "../../../../find/workload-defaults";
import { measureTokens, type MeasuredTokens } from "./measured-tokens";
import { finOpsPlanningEnabled, requireFinOpsPlanning } from "./finops-access";

export class WorkloadProfileService {
  private repo: WorkloadProfileRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new WorkloadProfileRepository(db, orgId);
  }

  async getEffective(input: {
    teamId?: string;
    projectId?: string;
  }): Promise<WorkloadProfileDocument | null> {
    if (!(await finOpsPlanningEnabled(this.db, this.orgId))) return null;
    const context = await this.resolveContext(input, false);
    return this.repo.findEffective(context);
  }

  /**
   * What a model would cost under the plan as it is now, at today's registry price. Null without a
   * plan, or when the model or its price isn't known.
   */
  async projectModel(input: { teamId?: string; projectId?: string; modelId: string }): Promise<ProjectedCost | null> {
    if (!ObjectId.isValid(input.modelId)) return null;
    const profile = await this.getEffective(input);
    if (!profile) return null;
    const model = await this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .findOne({ _id: new ObjectId(input.modelId) });
    if (!model) return null;
    const projection = projectCost(
      profile.scenarios.base,
      {
        inputUsdPer1kTokens: model.pricing?.input1kTokens,
        outputUsdPer1kTokens: model.pricing?.output1kTokens,
        currency: model.pricing?.currency,
      },
      { assumptions: profile.assumptions },
    );
    return projection.projectedMonthlyCostUsd === null ? null : projection;
  }

  /** Average token counts from the project's live runs, or null when it has none. */
  async getMeasuredTokens(projectId: string): Promise<MeasuredTokens | null> {
    await requireFinOpsPlanning(this.db, this.orgId);
    return measureTokens(this.db, this.orgId, parseId(projectId, "projectId")!);
  }

  async upsert(
    input: UpsertWorkloadProfileInput,
    actorId: ObjectId,
  ): Promise<WorkloadProfileDocument> {
    await requireFinOpsPlanning(this.db, this.orgId);
    this.validateInput(input);
    await this.resolveContext(
      {
        teamId: input.teamId,
        projectId: input.projectId,
      },
      true,
    );
    return this.repo.upsert(input, actorId);
  }

  async capturePricingSnapshot(
    profile: WorkloadProfileDocument,
    model: ModelDocument,
  ): Promise<PricingSnapshot> {
    await requireFinOpsPlanning(this.db, this.orgId);
    const snapshot: PricingSnapshot = {
      modelId: model._id.toString(),
      providerId: model.providerId.toString(),
      inputUsdPer1kTokens: finitePrice(model.pricing?.input1kTokens),
      outputUsdPer1kTokens: finitePrice(model.pricing?.output1kTokens),
      currency: model.pricing?.currency ?? profile.currency,
      capturedAt: new Date(),
      source: "model_registry",
    };
    await this.repo.addPricingSnapshot(profile._id, snapshot);
    return snapshot;
  }

  private async resolveContext(input: {
    teamId?: string;
    projectId?: string;
  }, validateReferences: boolean): Promise<{
    teamId?: ObjectId;
    projectId?: ObjectId;
  }> {
    const teamId = parseId(input.teamId, "teamId");
    const projectId = parseId(input.projectId, "projectId");

    if (projectId) {
      const project = await this.db.collection(PROJECTS_COLLECTION).findOne({
        _id: projectId,
        organizationId: this.orgId,
      });
      if (!project) {
        if (validateReferences) {
          throw new WorkloadProfileValidationError("Project not found");
        }
        return { projectId, teamId };
      }
      if (teamId && !project.teamId?.equals(teamId)) {
        if (validateReferences) {
          throw new WorkloadProfileValidationError(
            "Project does not belong to the selected team",
          );
        }
        // Reads follow the project. The caller's active team can differ
        // (Quick Compare, recommendations) and must not fail the lookup.
        return { projectId, teamId: project.teamId ?? undefined };
      }
      return {
        projectId,
        teamId: project.teamId ?? teamId,
      };
    }

    if (teamId && validateReferences) {
      const exists = await this.db.collection("teams").countDocuments({
        _id: teamId,
        organizationId: this.orgId,
      });
      if (!exists) {
        throw new WorkloadProfileValidationError("Team not found");
      }
    }
    return { teamId };
  }

  private validateInput(input: UpsertWorkloadProfileInput): void {
    if (!["organization", "team", "project"].includes(input.scope)) {
      throw new WorkloadProfileValidationError("scope is invalid");
    }
    if (typeof input.name !== "string" || !input.name.trim()) {
      throw new WorkloadProfileValidationError("name is required");
    }
    if (
      !input.scenarios ||
      typeof input.scenarios !== "object" ||
      !input.scenarios.base
    ) {
      throw new WorkloadProfileValidationError("scenarios.base is required");
    }
    if (input.currency != null && input.currency !== "USD") {
      throw new WorkloadProfileValidationError(
        "Only USD workload projections are currently supported",
      );
    }
    if (input.scope === "team" && !input.teamId) {
      throw new WorkloadProfileValidationError(
        "teamId is required for team scope",
      );
    }
    if (input.scope === "project" && !input.projectId) {
      throw new WorkloadProfileValidationError(
        "projectId is required for project scope",
      );
    }
    if (
      input.scope === "organization" &&
      (input.teamId || input.projectId)
    ) {
      throw new WorkloadProfileValidationError(
        "Organization profiles cannot specify teamId or projectId",
      );
    }
    validateScenario(input.scenarios.base, "base");
    if (input.scenarios.low) validateScenario(input.scenarios.low, "low");
    if (input.scenarios.high) validateScenario(input.scenarios.high, "high");
    const { low, base, high } = input.scenarios;
    if (low && requestsPerMonth(low) > requestsPerMonth(base)) {
      throw new WorkloadProfileValidationError("The low request volume must not be above the expected one");
    }
    if (high && requestsPerMonth(high) < requestsPerMonth(base)) {
      throw new WorkloadProfileValidationError("The high request volume must not be below the expected one");
    }
    if (input.sources != null) validateSources(input.sources);
  }
}

function validateSources(sources: NonNullable<UpsertWorkloadProfileInput["sources"]>): void {
  const allowed: Record<keyof typeof sources, string[]> = {
    requests: ["default", "estimate", "usage"],
    inputTokens: ["default", "estimate", "measured", "usage"],
    outputTokens: ["default", "estimate", "measured", "usage"],
  };
  for (const key of ["requests", "inputTokens", "outputTokens"] as const) {
    if (!allowed[key].includes(sources[key])) {
      throw new WorkloadProfileValidationError(`sources.${key} is invalid`);
    }
  }
}

function validateScenario(
  scenario: WorkloadScenario,
  name: string,
): void {
  if (scenario.requestPeriod !== "day" && scenario.requestPeriod !== "month") {
    throw new WorkloadProfileValidationError(
      `${name}.requestPeriod must be day or month`,
    );
  }
  for (const key of [
    "requestsPerPeriod",
    "inputTokensPerRequest",
    "outputTokensPerRequest",
    "daysPerMonth",
  ] as const) {
    const value = scenario[key];
    if (!Number.isFinite(value) || value < 0) {
      throw new WorkloadProfileValidationError(
        `${name}.${key} must be a non-negative number`,
      );
    }
  }
  if (scenario.daysPerMonth < 1 || scenario.daysPerMonth > 31) {
    throw new WorkloadProfileValidationError(
      `${name}.daysPerMonth must be between 1 and 31`,
    );
  }
}

function parseId(value: string | undefined, field: string): ObjectId | undefined {
  if (value == null) return undefined;
  if (!ObjectId.isValid(value)) {
    throw new WorkloadProfileValidationError(`${field} is invalid`);
  }
  return new ObjectId(value);
}

function finitePrice(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}
