import { type Db, ObjectId } from "mongodb";
import type { ModelDocument } from "../../../model-registry/workflows/catalog/model-registry.schema";
import { PRESETS_COLLECTION } from "../../../../modules/presets/preset.schema";
import {
  type PricingSnapshot,
  type UpsertWorkloadProfileInput,
  type WorkloadProfileDocument,
  type WorkloadScenario,
  WorkloadProfileValidationError,
} from "./cost-projection.schema";
import { WorkloadProfileRepository } from "./workload-profile.repository";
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
    workspaceId?: string;
  }): Promise<WorkloadProfileDocument | null> {
    if (!(await finOpsPlanningEnabled(this.db, this.orgId))) return null;
    const context = await this.resolveContext(input, false);
    return this.repo.findEffective(context);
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
        workspaceId: input.workspaceId,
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
    workspaceId?: string;
  }, validateReferences: boolean): Promise<{
    teamId?: ObjectId;
    workspaceId?: ObjectId;
  }> {
    const teamId = parseId(input.teamId, "teamId");
    const workspaceId = parseId(input.workspaceId, "workspaceId");

    if (workspaceId) {
      const workspace = await this.db.collection(PRESETS_COLLECTION).findOne({
        _id: workspaceId,
        organizationId: this.orgId,
      });
      if (!workspace) {
        if (validateReferences) {
          throw new WorkloadProfileValidationError("Workspace not found");
        }
        return { workspaceId, teamId };
      }
      if (teamId && !workspace.teamId?.equals(teamId)) {
        if (validateReferences) {
          throw new WorkloadProfileValidationError(
            "Workspace does not belong to the selected team",
          );
        }
        // Reads follow the workspace. The caller's active team can differ
        // (Model Matcher, recommendations) and must not fail the lookup.
        return { workspaceId, teamId: workspace.teamId ?? undefined };
      }
      return {
        workspaceId,
        teamId: workspace.teamId ?? teamId,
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
    if (!["organization", "team", "workspace"].includes(input.scope)) {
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
    if (input.scope === "workspace" && !input.workspaceId) {
      throw new WorkloadProfileValidationError(
        "workspaceId is required for workspace scope",
      );
    }
    if (
      input.scope === "organization" &&
      (input.teamId || input.workspaceId)
    ) {
      throw new WorkloadProfileValidationError(
        "Organization profiles cannot specify teamId or workspaceId",
      );
    }
    validateScenario(input.scenarios.base, "base");
    if (input.scenarios.low) validateScenario(input.scenarios.low, "low");
    if (input.scenarios.high) validateScenario(input.scenarios.high, "high");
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
