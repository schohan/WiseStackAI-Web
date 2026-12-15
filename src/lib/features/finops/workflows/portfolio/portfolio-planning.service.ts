import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import type { BenchmarkDocument } from "../../../benchmarks/workflows/runs/benchmark.schema";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { ProjectService } from "../../../../modules/projects/project.service";
import {
  PROJECTS_COLLECTION,
  type ProjectDocument,
} from "../../../../modules/projects/project.schema";
import type { Recommendation } from "../../../../modules/recommendation-engine/recommendation.schema";
import { CostGuardrailService } from "./cost-guardrail.service";
import type { CostGuardrailPolicyDocument } from "./cost-guardrail.schema";
import { projectCost } from "./cost-projection";
import type {
  ProjectedCost,
  WorkloadProfileDocument,
} from "./cost-projection.schema";
import { WorkloadProfileService } from "./workload-profile.service";
import { requireFinOpsPlanning } from "./finops-access";

export interface PortfolioProject {
  projectId: string;
  projectName: string;
  teamId: string | null;
  teamName: string | null;
  /** Who answers for the project; email when no name is set. */
  owner: { userId: string; label: string | null } | null;
  taskType: string;
  approvedModel: {
    benchmarkId: string;
    modelId: string;
    modelName: string;
    providerId: string;
    tier: string;
  } | null;
  workloadProfile: {
    id: string;
    name: string;
    scope: string;
  } | null;
  effectiveGuardrail: SerializedGuardrail | null;
  projectedEconomics: ProjectedCost | null;
  observedTestRunEconomics: {
    kind: "observed_test_run";
    currency: string;
    observedTestRunCostUsd: number;
  } | null;
  optimizationAlternatives: Array<{
    modelId: string;
    modelName: string;
    providerName: string;
    projectedMonthlyCostUsd: number;
    projectedAnnualCostUsd: number;
    projectedCostPerRequestUsd: number;
    deltaMonthlyUsd: number | null;
  }>;
}

interface SerializedGuardrail {
  id: string;
  scope: string;
  maxProjectedMonthlyUsd?: number;
  maxCostPerRequestUsd?: number;
  preferredStrategy: string;
}

export interface ConsolidationSignal {
  kind: "shared_approved_model" | "similar_requirements";
  key: string;
  projectIds: string[];
  projectNames: string[];
  message: string;
  disclaimer: string;
}

export function buildConsolidationSignals(
  projects: PortfolioProject[],
): ConsolidationSignal[] {
  const signals: ConsolidationSignal[] = [];
  const byApprovedModel = groupBy(
    projects.filter((project) => project.approvedModel),
    (project) => project.approvedModel!.modelId,
  );
  for (const [modelId, group] of byApprovedModel) {
    if (group.length < 2) continue;
    signals.push({
      kind: "shared_approved_model",
      key: modelId,
      projectIds: group.map((project) => project.projectId),
      projectNames: group.map((project) => project.projectName),
      message: `${group.length} projects use ${group[0].approvedModel!.modelName}; review shared benchmark and operational patterns.`,
      disclaimer:
        "This is an overlap signal only. Provider volume discounts and negotiated rates are not assumed.",
    });
  }
  const byTask = groupBy(projects, (project) => project.taskType || "other");
  for (const [taskType, group] of byTask) {
    if (group.length < 2) continue;
    signals.push({
      kind: "similar_requirements",
      key: taskType,
      projectIds: group.map((project) => project.projectId),
      projectNames: group.map((project) => project.projectName),
      message: `${group.length} ${taskType} projects may be candidates for shared model validation or consolidation.`,
      disclaimer:
        "Potential consolidation is based on requirement overlap; savings are not claimed and provider discounts are not assumed.",
    });
  }
  return signals;
}

export class PortfolioPlanningService {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async getDashboard(): Promise<{
    summary: {
      projectedMonthlyCostUsd: number;
      projectedAnnualCostUsd: number;
      observedTestRunCostUsd: number;
      projectedProjectCount: number;
      projectionUnavailableCount: number;
    };
    wiseStackCredits: {
      kind: "platform_credits";
      platformCredits: number;
    };
    projects: PortfolioProject[];
    consolidationSignals: ConsolidationSignal[];
  }> {
    await requireFinOpsPlanning(this.db, this.orgId);
    const projectDocs = await this.db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find({
        organizationId: this.orgId,
        status: { $ne: "archived" },
      })
      .sort({ name: 1 })
      .toArray();
    const teamIds = projectDocs
      .map((project) => project.teamId)
      .filter((id): id is ObjectId => id instanceof ObjectId);
    const teams = await this.db
      .collection<{ _id: ObjectId; name: string }>("teams")
      .find({ organizationId: this.orgId, _id: { $in: teamIds } })
      .toArray();
    const teamNames = new Map(
      teams.map((team) => [team._id.toString(), team.name]),
    );

    const projects = await Promise.all(
      projectDocs.map((project) => this.buildProject(project, teamNames)),
    );
    const projected = projects
      .map((project) => project.projectedEconomics)
      .filter(
        (cost): cost is ProjectedCost =>
          cost?.projectedMonthlyCostUsd != null,
      );
    const observed = projects
      .map((project) => project.observedTestRunEconomics)
      .filter((cost) => cost != null);
    const platformCredits = await new BillingService(
      this.db,
      this.orgId,
    ).getBalance();

    return {
      summary: {
        projectedMonthlyCostUsd: round2(
          projected.reduce(
            (sum, cost) => sum + (cost.projectedMonthlyCostUsd ?? 0),
            0,
          ),
        ),
        projectedAnnualCostUsd: round2(
          projected.reduce(
            (sum, cost) => sum + (cost.projectedAnnualCostUsd ?? 0),
            0,
          ),
        ),
        observedTestRunCostUsd: round6(
          observed.reduce(
            (sum, cost) => sum + cost.observedTestRunCostUsd,
            0,
          ),
        ),
        projectedProjectCount: projected.length,
        projectionUnavailableCount: projects.length - projected.length,
      },
      wiseStackCredits: {
        kind: "platform_credits",
        platformCredits,
      },
      projects,
      consolidationSignals: buildConsolidationSignals(projects),
    };
  }

  private async ownerOf(project: ProjectDocument): Promise<PortfolioProject["owner"]> {
    const ownerId = project.ownerId ?? project.createdBy;
    if (!ownerId) return null;
    const user = await this.db
      .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
      .findOne({ _id: ownerId }, { projection: { name: 1, email: 1 } });
    return { userId: ownerId.toString(), label: user?.name?.trim() || user?.email?.trim() || null };
  }

  private async buildProject(
    project: ProjectDocument,
    teamNames: Map<string, string>,
  ): Promise<PortfolioProject> {
    const projectId = project._id.toString();
    const teamId = project.teamId?.toString();
    const [benchmark, profile, guardrail] = await Promise.all([
      this.latestApprovedModel(project._id),
      new WorkloadProfileService(this.db, this.orgId).getEffective({
        teamId,
        projectId,
      }),
      new CostGuardrailService(this.db, this.orgId).getEffective({
        teamId,
        projectId,
      }),
    ]);
    const modelId = benchmark?.approvedModel?.modelId;
    const model =
      modelId && ObjectId.isValid(modelId)
        ? await this.db
            .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
            .findOne({ _id: new ObjectId(modelId) })
        : null;
    const selectedRecommendation = this.selectedRecommendation(benchmark);
    const projection =
      model && profile
        ? projectCost(
            profile.scenarios.base,
            {
              inputUsdPer1kTokens: model.pricing?.input1kTokens,
              outputUsdPer1kTokens: model.pricing?.output1kTokens,
              currency: model.pricing?.currency,
            },
            { assumptions: profile.assumptions },
          )
        : null;
    const alternatives = await this.getAlternatives(
      project,
      profile,
      modelId,
      projection?.projectedMonthlyCostUsd ?? null,
    );

    return {
      projectId,
      projectName: project.name,
      teamId: teamId ?? null,
      teamName: teamId ? (teamNames.get(teamId) ?? null) : null,
      owner: await this.ownerOf(project),
      taskType: project.requirements.taskType,
      approvedModel:
        benchmark?.approvedModel && model
          ? {
              benchmarkId: benchmark._id.toString(),
              modelId: model._id.toString(),
              modelName: model.displayName,
              providerId: model.providerId.toString(),
              tier: benchmark.approvedModel.tier,
            }
          : null,
      workloadProfile: serializeProfile(profile),
      effectiveGuardrail: serializeGuardrail(guardrail),
      projectedEconomics: projection,
      observedTestRunEconomics:
        selectedRecommendation?.observedTestRunEconomics ??
        (selectedRecommendation?.observedTestRunCostUsd == null
          ? null
          : {
              kind: "observed_test_run",
              currency: "USD",
              observedTestRunCostUsd:
                selectedRecommendation.observedTestRunCostUsd,
            }),
      optimizationAlternatives: alternatives,
    };
  }

  private async latestApprovedModel(
    projectId: ObjectId,
  ): Promise<BenchmarkDocument | null> {
    return this.db.collection<BenchmarkDocument>("benchmarks").findOne(
      {
        organizationId: this.orgId,
        projectId: projectId,
        approvedModel: { $exists: true },
      },
      { sort: { updatedAt: -1 } },
    );
  }

  private selectedRecommendation(
    benchmark: BenchmarkDocument | null,
  ): Recommendation | null {
    const tier =
      benchmark?.approvedModel?.tier ??
      benchmark?.recommendations?.selectedTier;
    if (!tier) return null;
    return (
      benchmark?.recommendations?.recommendations.find(
        (recommendation) => recommendation.tier === tier,
      ) ?? null
    );
  }

  private async getAlternatives(
    project: ProjectDocument,
    profile: WorkloadProfileDocument | null,
    approvedModelId: string | undefined,
    approvedModelMonthly: number | null,
  ): Promise<PortfolioProject["optimizationAlternatives"]> {
    if (!profile) return [];
    const matches = await new ProjectService(
      this.db,
      this.orgId,
    ).matchProjectToModels(project._id);
    return matches
      .filter(
        (match) =>
          match.modelId !== approvedModelId &&
          Object.values(match.criteriaMet).every(Boolean),
      )
      .map((match) => {
        const projection = projectCost(profile.scenarios.base, {
          inputUsdPer1kTokens: match.pricing.input1kTokens,
          outputUsdPer1kTokens: match.pricing.output1kTokens,
          currency: match.pricing.currency,
        });
        if (
          projection.projectedMonthlyCostUsd == null ||
          projection.projectedAnnualCostUsd == null ||
          projection.projectedCostPerRequestUsd == null
        ) {
          return null;
        }
        return {
          modelId: match.modelId,
          modelName: match.modelName,
          providerName: match.providerName,
          projectedMonthlyCostUsd: projection.projectedMonthlyCostUsd,
          projectedAnnualCostUsd: projection.projectedAnnualCostUsd,
          projectedCostPerRequestUsd: projection.projectedCostPerRequestUsd,
          deltaMonthlyUsd:
            approvedModelMonthly == null
              ? null
              : round2(projection.projectedMonthlyCostUsd - approvedModelMonthly),
        };
      })
      .filter(
        (
          alternative,
        ): alternative is PortfolioProject["optimizationAlternatives"][number] =>
          alternative != null,
      )
      .sort(
        (a, b) =>
          a.projectedMonthlyCostUsd - b.projectedMonthlyCostUsd,
      )
      .slice(0, 3);
  }
}

function serializeProfile(
  profile: WorkloadProfileDocument | null,
): PortfolioProject["workloadProfile"] {
  return profile
    ? {
        id: profile._id.toString(),
        name: profile.name,
        scope: profile.scope,
      }
    : null;
}

function serializeGuardrail(
  policy: CostGuardrailPolicyDocument | null,
): SerializedGuardrail | null {
  return policy
    ? {
        id: policy._id.toString(),
        scope: policy.scope,
        ...(policy.maxProjectedMonthlyUsd == null
          ? {}
          : { maxProjectedMonthlyUsd: policy.maxProjectedMonthlyUsd }),
        ...(policy.maxCostPerRequestUsd == null
          ? {}
          : { maxCostPerRequestUsd: policy.maxCostPerRequestUsd }),
        preferredStrategy: policy.preferredStrategy,
      }
    : null;
}

function groupBy<T>(
  values: T[],
  key: (value: T) => string,
): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const value of values) {
    const groupKey = key(value);
    const group = result.get(groupKey) ?? [];
    group.push(value);
    result.set(groupKey, group);
  }
  return result;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
