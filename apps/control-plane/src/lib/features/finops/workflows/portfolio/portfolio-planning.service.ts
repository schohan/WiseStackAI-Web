import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import type { BenchmarkDocument } from "../../../benchmarks/workflows/runs/benchmark.schema";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { PresetService } from "../../../../modules/presets/preset.service";
import {
  PRESETS_COLLECTION,
  type PresetDocument,
} from "../../../../modules/presets/preset.schema";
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

export interface PortfolioWorkspace {
  workspaceId: string;
  workspaceName: string;
  teamId: string | null;
  teamName: string | null;
  /** Who answers for the workspace; email when no name is set. */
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
  workspaceIds: string[];
  workspaceNames: string[];
  message: string;
  disclaimer: string;
}

export function buildConsolidationSignals(
  workspaces: PortfolioWorkspace[],
): ConsolidationSignal[] {
  const signals: ConsolidationSignal[] = [];
  const byApprovedModel = groupBy(
    workspaces.filter((workspace) => workspace.approvedModel),
    (workspace) => workspace.approvedModel!.modelId,
  );
  for (const [modelId, group] of byApprovedModel) {
    if (group.length < 2) continue;
    signals.push({
      kind: "shared_approved_model",
      key: modelId,
      workspaceIds: group.map((workspace) => workspace.workspaceId),
      workspaceNames: group.map((workspace) => workspace.workspaceName),
      message: `${group.length} workspaces use ${group[0].approvedModel!.modelName}; review shared benchmark and operational patterns.`,
      disclaimer:
        "This is an overlap signal only. Provider volume discounts and negotiated rates are not assumed.",
    });
  }
  const byTask = groupBy(workspaces, (workspace) => workspace.taskType || "other");
  for (const [taskType, group] of byTask) {
    if (group.length < 2) continue;
    signals.push({
      kind: "similar_requirements",
      key: taskType,
      workspaceIds: group.map((workspace) => workspace.workspaceId),
      workspaceNames: group.map((workspace) => workspace.workspaceName),
      message: `${group.length} ${taskType} workspaces may be candidates for shared model validation or consolidation.`,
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
      projectedWorkspaceCount: number;
      projectionUnavailableCount: number;
    };
    wiseStackCredits: {
      kind: "platform_credits";
      platformCredits: number;
    };
    workspaces: PortfolioWorkspace[];
    consolidationSignals: ConsolidationSignal[];
  }> {
    await requireFinOpsPlanning(this.db, this.orgId);
    const presets = await this.db
      .collection<PresetDocument>(PRESETS_COLLECTION)
      .find({
        organizationId: this.orgId,
        presetKind: "workspace",
        status: { $ne: "archived" },
      })
      .sort({ name: 1 })
      .toArray();
    const teamIds = presets
      .map((preset) => preset.teamId)
      .filter((id): id is ObjectId => id instanceof ObjectId);
    const teams = await this.db
      .collection<{ _id: ObjectId; name: string }>("teams")
      .find({ organizationId: this.orgId, _id: { $in: teamIds } })
      .toArray();
    const teamNames = new Map(
      teams.map((team) => [team._id.toString(), team.name]),
    );

    const workspaces = await Promise.all(
      presets.map((preset) => this.buildWorkspace(preset, teamNames)),
    );
    const projected = workspaces
      .map((workspace) => workspace.projectedEconomics)
      .filter(
        (cost): cost is ProjectedCost =>
          cost?.projectedMonthlyCostUsd != null,
      );
    const observed = workspaces
      .map((workspace) => workspace.observedTestRunEconomics)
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
        projectedWorkspaceCount: projected.length,
        projectionUnavailableCount: workspaces.length - projected.length,
      },
      wiseStackCredits: {
        kind: "platform_credits",
        platformCredits,
      },
      workspaces,
      consolidationSignals: buildConsolidationSignals(workspaces),
    };
  }

  private async ownerOf(preset: PresetDocument): Promise<PortfolioWorkspace["owner"]> {
    const ownerId = preset.ownerId ?? preset.createdBy;
    if (!ownerId) return null;
    const user = await this.db
      .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
      .findOne({ _id: ownerId }, { projection: { name: 1, email: 1 } });
    return { userId: ownerId.toString(), label: user?.name?.trim() || user?.email?.trim() || null };
  }

  private async buildWorkspace(
    preset: PresetDocument,
    teamNames: Map<string, string>,
  ): Promise<PortfolioWorkspace> {
    const workspaceId = preset._id.toString();
    const teamId = preset.teamId?.toString();
    const [benchmark, profile, guardrail] = await Promise.all([
      this.latestApprovedModel(preset._id),
      new WorkloadProfileService(this.db, this.orgId).getEffective({
        teamId,
        workspaceId,
      }),
      new CostGuardrailService(this.db, this.orgId).getEffective({
        teamId,
        workspaceId,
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
      preset,
      profile,
      modelId,
      projection?.projectedMonthlyCostUsd ?? null,
    );

    return {
      workspaceId,
      workspaceName: preset.name,
      teamId: teamId ?? null,
      teamName: teamId ? (teamNames.get(teamId) ?? null) : null,
      owner: await this.ownerOf(preset),
      taskType: preset.requirements.taskType,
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
    workspaceId: ObjectId,
  ): Promise<BenchmarkDocument | null> {
    return this.db.collection<BenchmarkDocument>("benchmarks").findOne(
      {
        organizationId: this.orgId,
        presetId: workspaceId,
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
    preset: PresetDocument,
    profile: WorkloadProfileDocument | null,
    approvedModelId: string | undefined,
    approvedModelMonthly: number | null,
  ): Promise<PortfolioWorkspace["optimizationAlternatives"]> {
    if (!profile) return [];
    const matches = await new PresetService(
      this.db,
      this.orgId,
    ).matchPresetToModels(preset._id);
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
        ): alternative is PortfolioWorkspace["optimizationAlternatives"][number] =>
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
): PortfolioWorkspace["workloadProfile"] {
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
