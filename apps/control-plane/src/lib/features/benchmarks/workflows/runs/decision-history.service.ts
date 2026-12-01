import { type Db, type Filter, ObjectId } from "mongodb";
import {
  BENCHMARKS_COLLECTION,
  type BenchmarkDocument,
} from "./benchmark.schema";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import type { DecisionWithoutBenchmark } from "./benchmark-governance.schema";

// ── Types ────────────────────────────────────────────────────────────

export interface DecisionHistoryOptions {
  from?: Date;
  to?: Date;
  teamId?: string;
  presetId?: string;
  search?: string;
  limit: number;
  offset: number;
}

export interface DecisionSummary {
  benchmarkId: string;
  benchmarkName: string;
  presetName: string | null;
  datasetId: string;
  selectedModel: {
    modelId: string;
    modelName: string;
    providerName: string;
  } | null;
  tierChosen: string;
  /**
   * Approval state: `approved` once promoted to approved model, `proposed` while
   * awaiting review, `rejected` after a rejection, `recorded` for selections
   * outside a workspace (no approval step).
   */
  decisionStatus: DecisionStatus;
  selectedBy: string | null;
  selectedAt: string | null;
  overrideReason: string | null;
  benchmarkSummary: BenchmarkDocument["summary"] | null;
  /** Set when the model was picked without a benchmark: the reason approvers read. */
  withoutBenchmark: DecisionWithoutBenchmark | null;
  teamId: string;
  createdAt: string;
  completedAt: string | null;
}

export type DecisionStatus = "approved" | "proposed" | "rejected" | "recorded";

export function decisionStatusOf(ev: Pick<BenchmarkDocument, "approvedModel" | "recommendation">): DecisionStatus {
  const proposal = ev.recommendation;
  if (proposal?.status === "proposed") return "proposed";
  if (ev.approvedModel) return "approved";
  if (proposal?.status === "rejected") return "rejected";
  return "recorded";
}

export interface DecisionHistoryResult {
  decisions: DecisionSummary[];
  total: number;
}

export interface DecisionDetail {
  benchmark: BenchmarkDocument;
  modelNames: Record<string, string>;
  datasetName: string | null;
  presetName: string | null;
  selectedByName: string | null;
  timeline: TimelineEvent[];
}

export interface TimelineEvent {
  type: string;
  timestamp: string;
  label: string;
  action?: string;
}

// ── Service ──────────────────────────────────────────────────────────

export class DecisionHistoryService {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async getDecisionHistory(
    options: DecisionHistoryOptions,
  ): Promise<DecisionHistoryResult> {
    const filter: Filter<BenchmarkDocument> = {
      organizationId: this.orgId,
      "recommendations.selectedTier": { $exists: true },
    };

    if (options.from ?? options.to) {
      filter["recommendations.selectedAt"] = {};
      if (options.from) {
        (filter["recommendations.selectedAt"] as Record<string, Date>).$gte =
          options.from;
      }
      if (options.to) {
        (filter["recommendations.selectedAt"] as Record<string, Date>).$lte =
          options.to;
      }
    }

    if (options.teamId && ObjectId.isValid(options.teamId)) {
      filter.teamId = new ObjectId(options.teamId);
    }

    if (options.presetId && ObjectId.isValid(options.presetId)) {
      filter.presetId = new ObjectId(options.presetId);
    }

    if (options.search) {
      const searchRegex = { $regex: options.search, $options: "i" };
      filter.$or = [
        { name: searchRegex },
        { "recommendations.presetName": searchRegex },
        { "recommendations.recommendations.modelName": searchRegex },
        { "recommendations.recommendations.providerName": searchRegex },
      ];
    }

    const col =
      this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);

    const [benchmarks, total] = await Promise.all([
      col
        .find(filter)
        .sort({ "recommendations.selectedAt": -1 })
        .skip(options.offset)
        .limit(options.limit)
        .toArray(),
      col.countDocuments(filter),
    ]);

    const decisions: DecisionSummary[] = benchmarks.map((ev) => {
      const recs = ev.recommendations;
      const selectedTier = recs?.selectedTier;
      const selectedRec = recs?.recommendations.find(
        (r) => r.tier === selectedTier,
      );

      return {
        benchmarkId: ev._id.toString(),
        benchmarkName: ev.name,
        presetName: recs?.presetName ?? null,
        datasetId: ev.datasetId?.toString() ?? "",
        selectedModel: selectedRec
          ? {
              modelId: selectedRec.modelId,
              modelName: selectedRec.modelName,
              providerName: selectedRec.providerName,
            }
          : null,
        tierChosen: selectedTier ?? "",
        decisionStatus: decisionStatusOf(ev),
        selectedBy: recs?.selectedBy?.toString() ?? null,
        selectedAt: recs?.selectedAt?.toISOString() ?? null,
        overrideReason: recs?.overrideReason ?? null,
        benchmarkSummary: ev.summary ?? null,
        withoutBenchmark: ev.recommendation?.withoutBenchmark ?? ev.approvedModel?.withoutBenchmark ?? null,
        teamId: ev.teamId.toString(),
        createdAt: ev.createdAt.toISOString(),
        completedAt: ev.completedAt?.toISOString() ?? null,
      };
    });

    return { decisions, total };
  }

  async getDecisionDetail(
    benchmarkId: ObjectId,
  ): Promise<DecisionDetail | null> {
    const benchmark = await this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOne({
        _id: benchmarkId,
        organizationId: this.orgId,
        "recommendations.selectedTier": { $exists: true },
      });

    if (!benchmark) return null;

    const [modelNames, datasetName, presetName, selectedByName] =
      await Promise.all([
        this.resolveModelNames(benchmark.modelIds),
        benchmark.datasetId ? this.resolveDatasetName(benchmark.datasetId) : Promise.resolve(null),
        Promise.resolve(benchmark.recommendations?.presetName ?? null),
        benchmark.recommendations?.selectedBy
          ? this.resolveUserName(benchmark.recommendations.selectedBy)
          : Promise.resolve(null),
      ]);

    const timeline = await this.buildTimeline(benchmark);

    return {
      benchmark,
      modelNames,
      datasetName,
      presetName,
      selectedByName,
      timeline,
    };
  }

  async searchDecisions(
    query: string,
  ): Promise<DecisionSummary[]> {
    return (
      await this.getDecisionHistory({
        search: query,
        limit: 50,
        offset: 0,
      })
    ).decisions;
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private async resolveModelNames(
    modelIds: ObjectId[],
  ): Promise<Record<string, string>> {
    if (modelIds.length === 0) return {};

    const models = await this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({ _id: { $in: modelIds } })
      .project({ _id: 1, displayName: 1 })
      .toArray();

    const map: Record<string, string> = {};
    for (const m of models) {
      map[m._id.toString()] = m.displayName as string;
    }
    return map;
  }

  private async resolveDatasetName(
    datasetId: ObjectId,
  ): Promise<string | null> {
    const ds = await this.db
      .collection("goldenDatasets")
      .findOne(
        { _id: datasetId, organizationId: this.orgId },
        { projection: { name: 1 } },
      );
    return (ds?.name as string) ?? null;
  }

  private async resolveUserName(userId: ObjectId): Promise<string | null> {
    const user = await this.db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ _id: userId }, { projection: { name: 1, email: 1 } });

    if (!user) return null;
    return (user.name as string) ?? (user.email as string) ?? null;
  }

  private async buildTimeline(benchmark: BenchmarkDocument): Promise<TimelineEvent[]> {
    const events: TimelineEvent[] = [];

    events.push({
      type: "created",
      timestamp: benchmark.createdAt.toISOString(),
      label: benchmark.kind === "decision" ? "Model picked without a benchmark" : "Benchmark created",
    });

    if (benchmark.startedAt) {
      events.push({
        type: "started",
        timestamp: benchmark.startedAt.toISOString(),
        label: "Benchmark run started",
      });
    }

    if (benchmark.completedAt) {
      events.push({
        type: "completed",
        timestamp: benchmark.completedAt.toISOString(),
        label: "Benchmark completed",
      });
    }

    if (benchmark.recommendations?.generatedAt) {
      events.push({
        type: "recommendation_generated",
        timestamp: benchmark.recommendations.generatedAt.toISOString(),
        label: "Recommendations generated",
      });
    }

    const governanceActions = new Set([
      "recommendation.select",
      "quickcompare.winner",
      "benchmark.recommendation.accept",
      "benchmark.recommendation.submit",
      "benchmark.recommendation.approve",
      "benchmark.recommendation.reject",
      "finops.guardrail.override",
      "compliance.policy_create",
      "compliance.policy_update",
      "compliance.policy_delete",
      "member.role_change",
      "role.create",
      "role.update",
      "role.delete",
      "permission.update",
    ]);
    const auditEntries = await new AuditLogRepository(this.db).findByOrg(
      this.orgId,
      { from: benchmark.createdAt, to: new Date(), limit: 200, offset: 0 },
    );
    for (const entry of auditEntries) {
      if (!governanceActions.has(entry.action)) continue;
      if (
        entry.resourceType === "benchmark" &&
        entry.resourceId?.toString() !== benchmark._id.toString()
      ) continue;
      events.push({
        type: entry.action.includes("recommendation")
          ? "recommendation"
          : entry.action.includes("override")
            ? "override"
            : entry.action.startsWith("compliance.")
              ? "policy"
              : entry.action.startsWith("role.") || entry.action === "member.role_change"
                ? "role"
                : "selection_made",
        timestamp: entry.timestamp.toISOString(),
        label: governanceLabel(entry.action),
        action: entry.action,
      });
    }

    events.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    return events.filter((event, index, all) =>
      all.findIndex((candidate) =>
        candidate.type === event.type &&
        candidate.timestamp === event.timestamp &&
        candidate.label === event.label,
      ) === index,
    );
  }
}

function governanceLabel(action: string): string {
  const labels: Record<string, string> = {
    "recommendation.select": "Model recommendation selected",
    "quickcompare.winner": "Quick Compare winner selected",
    "benchmark.recommendation.accept": "ApprovedModel model accepted",
    "benchmark.recommendation.submit": "Model submitted for approval",
    "benchmark.recommendation.approve": "Model decision approved",
    "benchmark.recommendation.reject": "Model decision rejected",
    "finops.guardrail.override": "Cost guardrail overridden",
    "compliance.policy_create": "Compliance policy created",
    "compliance.policy_update": "Compliance policy updated",
    "compliance.policy_delete": "Compliance policy deleted",
    "member.role_change": "Member role changed",
    "role.create": "Role created",
    "role.update": "Role updated",
    "role.delete": "Role deleted",
    "permission.update": "Role permissions updated",
  };
  return labels[action] ?? action;
}
