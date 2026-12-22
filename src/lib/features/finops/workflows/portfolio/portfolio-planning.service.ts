import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import { scenarioKey } from "../../../../find/approval-scope";
import { scenarioLabel } from "../../../../find/scenario-label";
import { requestsPerMonth, startingNumberCount, workloadSources, type WorkloadSources } from "../../../../find/workload-defaults";
import { modelsOutsideOrgAccess } from "../../../../modules/model-access/model-access";
import { isMockRun } from "../../../../modules/platform-models/run-model";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../../benchmarks/workflows/runs/benchmark.schema";
import { sumCosts } from "../../../model-registry/workflows/catalog/model-pricing";
import { PERF_LEADERBOARD_KEY } from "../../../model-scoring/workflows/scoring/model-scoring.schema";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { ProjectService } from "../../../../modules/projects/project.service";
import {
  PROJECTS_COLLECTION,
  type ProjectDocument,
} from "../../../../modules/projects/project.schema";
import type { ProjectMatchResult } from "../../../../modules/projects/project.schema";
import { CostGuardrailService } from "./cost-guardrail.service";
import type { CostGuardrailPolicyDocument } from "./cost-guardrail.schema";
import { observedTestRunCost, projectCost } from "./cost-projection";
import {
  COST_METHODOLOGY_VERSION,
  type ObservedTestRunCost,
  type ProjectedCost,
  type WorkloadProfileDocument,
  type WorkloadScenario,
  type WorkloadScenarios,
} from "./cost-projection.schema";
import { WorkloadProfileService } from "./workload-profile.service";
import { requireFinOpsPlanning } from "./finops-access";

export interface CheaperAlternative {
  modelId: string;
  modelName: string;
  providerName: string;
  projectedMonthlyCostUsd: number;
  savingMonthlyUsd: number;
  publishedScore: number;
}

export interface MonthlyRange {
  lowUsd: number;
  highUsd: number;
}

/** The model approved for one scenario of a project. */
export interface PlannedApproval {
  benchmarkId: string;
  scenarioLabel: string;
  modelId: string;
  modelName: string;
  tier: string;
  /** Null without a workload plan, or when the model has left the registry. */
  projectedEconomics: ProjectedCost | null;
  /** Null when no provider was called: a sample run, or a decision without a benchmark. */
  observedTestRunEconomics: ObservedTestRunCost | null;
  /** Monthly cost at the plan's low and high volume. Null when the plan has neither. */
  monthlyRange: MonthlyRange | null;
  /**
   * Cheaper models that meet the project's requirements and score at least as high on the published
   * index. Null when there is nothing to compare: no cost estimate, or no published score.
   */
  alternatives: CheaperAlternative[] | null;
}

export interface PortfolioProject {
  projectId: string;
  projectName: string;
  teamId: string | null;
  teamName: string | null;
  /** Who answers for the project; email when no name is set. */
  owner: { userId: string; label: string | null } | null;
  /** One per scenario, newest first. */
  approvals: PlannedApproval[];
  workload: {
    scope: string;
    requestsPerMonth: number;
    inputTokensPerRequest: number;
    outputTokensPerRequest: number;
    sources: WorkloadSources;
  } | null;
  effectiveGuardrail: SerializedGuardrail | null;
  /** All approvals together. Null unless every one of them has a cost. */
  projectedEconomics: {
    projectedMonthlyCostUsd: number;
    projectedAnnualCostUsd: number;
    monthlyRange: MonthlyRange | null;
    methodologyVersion: string;
    assumptions: string[];
  } | null;
}

interface SerializedGuardrail {
  id: string;
  scope: string;
  maxProjectedMonthlyUsd?: number;
  maxCostPerRequestUsd?: number;
}

const ALTERNATIVES_SHOWN = 3;
/** Listings that can't stand in for a live model: batch answers arrive later, free ones are rate-limited. */
const NOT_LIVE_VARIANTS = new Set(["batch", "free"]);

/**
 * Cheapest first: models that cost less than the approved one and score at least as high. A zero
 * price is left out: it may be one nobody recorded.
 */
export function cheaperAlternatives(
  matches: readonly ProjectMatchResult[],
  approved: { modelId: string; publishedScore: number | null; projectedMonthlyCostUsd: number | null },
  workload: WorkloadScenario,
): CheaperAlternative[] | null {
  const { publishedScore, projectedMonthlyCostUsd: current } = approved;
  if (publishedScore === null || current === null) return null;
  return matches
    .flatMap((match) => {
      if (match.modelId === approved.modelId || !Object.values(match.criteriaMet).every(Boolean)) return [];
      if (match.variant && NOT_LIVE_VARIANTS.has(match.variant)) return [];
      if (match.publishedScore === null || match.publishedScore < publishedScore) return [];
      const cost = projectCost(workload, priceInput(match.pricing)).projectedMonthlyCostUsd;
      if (!cost || cost >= current) return [];
      return [{
        modelId: match.modelId,
        modelName: match.modelName,
        providerName: match.providerName,
        projectedMonthlyCostUsd: cost,
        savingMonthlyUsd: round2(current - cost),
        publishedScore: match.publishedScore,
      }];
    })
    .sort((a, b) => a.projectedMonthlyCostUsd - b.projectedMonthlyCostUsd)
    .slice(0, ALTERNATIVES_SHOWN);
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
      /** Null when no project's plan has a low or high volume. A project without one adds its single figure. */
      projectedMonthlyRange: MonthlyRange | null;
      observedTestRunCostUsd: number;
      projectedProjectCount: number;
      projectionUnavailableCount: number;
      /** Projects in the total whose plan still holds any of the starting figures. */
      startingNumbersCount: number;
    };
    wiseStackCredits: {
      kind: "platform_credits";
      platformCredits: number;
    };
    projects: PortfolioProject[];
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
        (cost): cost is NonNullable<typeof cost> => cost !== null,
      );
    const observed = projects
      .flatMap((project) => project.approvals)
      .flatMap((approval) => approval.observedTestRunEconomics ?? []);
    const platformCredits = await new BillingService(
      this.db,
      this.orgId,
    ).getBalance();

    return {
      summary: {
        projectedMonthlyCostUsd: round2(
          projected.reduce(
            (sum, cost) => sum + cost.projectedMonthlyCostUsd,
            0,
          ),
        ),
        projectedAnnualCostUsd: round2(
          projected.reduce(
            (sum, cost) => sum + cost.projectedAnnualCostUsd,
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
        projectedMonthlyRange: addRanges(projected),
        startingNumbersCount: projects.filter(
          (project) => project.projectedEconomics && project.workload && startingNumberCount(project.workload.sources) > 0,
        ).length,
      },
      wiseStackCredits: {
        kind: "platform_credits",
        platformCredits,
      },
      projects,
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
    const [approvalRecords, profile, guardrail] = await Promise.all([
      this.currentApprovals(project._id),
      new WorkloadProfileService(this.db, this.orgId).getEffective({
        teamId,
        projectId,
      }),
      new CostGuardrailService(this.db, this.orgId).getEffective({
        teamId,
        projectId,
      }),
    ]);
    const approvals = await this.planApprovals(project, approvalRecords, profile);
    const costs = approvals.map((approval) => approval.projectedEconomics?.projectedMonthlyCostUsd ?? null);
    const monthly = sumCosts(costs);

    return {
      projectId,
      projectName: project.name,
      teamId: teamId ?? null,
      teamName: teamId ? (teamNames.get(teamId) ?? null) : null,
      owner: await this.ownerOf(project),
      approvals,
      workload: profile ? serializeWorkload(profile) : null,
      effectiveGuardrail: serializeGuardrail(guardrail),
      projectedEconomics:
        approvals.length === 0 || monthly === null
          ? null
          : {
              projectedMonthlyCostUsd: round6(monthly),
              projectedAnnualCostUsd: round6(monthly * 12),
              monthlyRange: addRanges(
                approvals.map((approval) => ({
                  projectedMonthlyCostUsd: approval.projectedEconomics?.projectedMonthlyCostUsd ?? 0,
                  monthlyRange: approval.monthlyRange,
                })),
              ),
              methodologyVersion: COST_METHODOLOGY_VERSION,
              assumptions: [
                ...(profile?.assumptions ?? []),
                ...(approvals.length > 1
                  ? [`Requests are split evenly between the project's ${approvals.length} approved models.`]
                  : []),
              ],
            },
    };
  }

  /**
   * The approvals that stand, one group of records per scenario. An approval is written to a run and
   * to its benchmark, so both copies are in the group, the newest approval first.
   */
  private async currentApprovals(projectId: ObjectId): Promise<BenchmarkDocument[][]> {
    const records = await this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({
        organizationId: this.orgId,
        projectId,
        status: { $ne: "archived" },
        approvedModel: { $exists: true },
        "approvedModel.supersededAt": { $exists: false },
      })
      .sort({ "approvedModel.acceptedAt": -1 })
      .toArray();
    const byScenario = new Map<string, BenchmarkDocument[]>();
    for (const record of records) {
      const key = scenarioKey(record.scenarioId);
      const group = byScenario.get(key);
      if (!group) byScenario.set(key, [record]);
      else if (group[0]!.approvedModel!.modelId === record.approvedModel!.modelId) group.push(record);
    }
    return [...byScenario.values()];
  }

  private async planApprovals(
    project: ProjectDocument,
    groups: BenchmarkDocument[][],
    profile: WorkloadProfileDocument | null,
  ): Promise<PlannedApproval[]> {
    if (groups.length === 0) return [];
    const ids = groups
      .map(([record]) => record!.approvedModel!.modelId)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    const models = await this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({ _id: { $in: ids } })
      .toArray();
    const modelById = new Map(models.map((model) => [model._id.toString(), model]));
    // The plan is the project's whole volume, so each approved model gets a share of it, not all of it.
    const share = (scenario: WorkloadScenario | undefined) =>
      scenario && { ...scenario, requestsPerPeriod: scenario.requestsPerPeriod / groups.length };
    const workload = share(profile?.scenarios.base);
    const [low, high] = [share(profile?.scenarios.low), share(profile?.scenarios.high)];
    const matches = workload && models.length > 0 ? await this.allowedMatches(project._id) : [];

    return groups.map((records) => {
      const record = records[0]!;
      const approved = record.approvedModel!;
      const model = modelById.get(approved.modelId);
      const projection =
        model && workload
          ? projectCost(workload, priceInput(model.pricing), { assumptions: profile?.assumptions })
          : null;
      return {
        benchmarkId: record._id.toString(),
        scenarioLabel: scenarioLabel(record.scenarioId),
        modelId: approved.modelId,
        modelName: model?.displayName ?? approved.withoutBenchmark?.modelName ?? "Model no longer in the registry",
        tier: approved.tier,
        projectedEconomics: projection,
        observedTestRunEconomics: measuredRunCost(records),
        monthlyRange: model && workload ? monthlyRange(model, { low, base: workload, high }) : null,
        alternatives:
          model && workload
            ? cheaperAlternatives(
                matches,
                {
                  modelId: approved.modelId,
                  publishedScore: model.leaderboardScores?.[PERF_LEADERBOARD_KEY] ?? null,
                  projectedMonthlyCostUsd: projection?.projectedMonthlyCostUsd ?? null,
                },
                workload,
              )
            : null,
      };
    });
  }

  /** Every model that fits the project and that the organization lets its members use. */
  private async allowedMatches(projectId: ObjectId): Promise<ProjectMatchResult[]> {
    const matches = await new ProjectService(this.db, this.orgId).matchProjectToModels(projectId, { limit: Infinity });
    const outside = new Set(
      (await modelsOutsideOrgAccess(this.db, this.orgId, { by: "catalogModelId", ids: matches.map((match) => match.modelId) }))
        .map((model) => model.id),
    );
    return matches.filter((match) => !outside.has(match.modelId));
  }
}

/** What the approved model's benchmark run cost, or null when no provider was called for it. */
function measuredRunCost(records: BenchmarkDocument[]): ObservedTestRunCost | null {
  for (const record of records) {
    if (isMockRun(record.modelSnapshots)) continue;
    const cost = record.recommendations?.recommendations
      .find((pick) => pick.modelId === record.approvedModel!.modelId)?.observedTestRunCostUsd;
    if (cost != null) return observedTestRunCost(cost);
  }
  return null;
}

function monthlyRange(model: ModelDocument, scenarios: WorkloadScenarios): MonthlyRange | null {
  const { low, base, high } = scenarios;
  if (!low && !high) return null;
  const cost = (scenario: WorkloadScenario) => projectCost(scenario, priceInput(model.pricing)).projectedMonthlyCostUsd;
  const [lowUsd, highUsd] = [cost(low ?? base), cost(high ?? base)];
  return lowUsd === null || highUsd === null ? null : { lowUsd, highUsd };
}

/** The ranges added up; a part without one adds its single figure to both ends. */
function addRanges(parts: Array<{ projectedMonthlyCostUsd: number; monthlyRange: MonthlyRange | null }>): MonthlyRange | null {
  if (!parts.some((part) => part.monthlyRange)) return null;
  const sum = (end: keyof MonthlyRange) =>
    round6(parts.reduce((total, part) => total + (part.monthlyRange?.[end] ?? part.projectedMonthlyCostUsd), 0));
  return { lowUsd: sum("lowUsd"), highUsd: sum("highUsd") };
}

function priceInput(pricing: { input1kTokens?: number; output1kTokens?: number; currency?: string } | undefined) {
  return {
    inputUsdPer1kTokens: pricing?.input1kTokens,
    outputUsdPer1kTokens: pricing?.output1kTokens,
    currency: pricing?.currency,
  };
}

function serializeWorkload(profile: WorkloadProfileDocument): NonNullable<PortfolioProject["workload"]> {
  const base = profile.scenarios.base;
  const numbers = {
    requestsPerMonth: requestsPerMonth(base),
    inputTokensPerRequest: base.inputTokensPerRequest,
    outputTokensPerRequest: base.outputTokensPerRequest,
  };
  return { scope: profile.scope, ...numbers, sources: workloadSources(numbers, profile.sources) };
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
      }
    : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
