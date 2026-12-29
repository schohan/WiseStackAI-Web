import { shownRecordName } from "../../../../decision-name";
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
import { isSupersededApproval } from "../../../../find/approval-scope";
import { scenarioFilter } from "./approval-supersede";

// ── Types ────────────────────────────────────────────────────────────

export interface DecisionHistoryOptions {
  from?: Date;
  to?: Date;
  teamId?: string;
  projectId?: string;
  /** A scenario id, or "general" for work with no scenario. */
  scenarioId?: string;
  search?: string;
  limit: number;
  offset: number;
}

export interface DecisionSummary {
  benchmarkId: string;
  benchmarkName: string;
  projectName: string | null;
  /** Null for General. */
  scenarioId: string | null;
  datasetId: string;
  selectedModel: {
    modelId: string;
    modelName: string;
    providerName: string;
  } | null;
  tierChosen: string;
  /**
   * Approval state: `approved` once promoted to approved model, `superseded` once a later approval
   * in the same project and scenario replaced it, `proposed` while
   * awaiting review, `rejected` after a rejection, `recorded` for selections
   * outside a project (no approval step).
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

export type DecisionStatus = "approved" | "superseded" | "proposed" | "changes_requested" | "rejected" | "withdrawn" | "recorded";

export function decisionStatusOf(ev: Pick<BenchmarkDocument, "approvedModel" | "recommendation">): DecisionStatus {
  const proposal = ev.recommendation;
  if (proposal?.status === "proposed") return "proposed";
  if (proposal?.status === "changes_requested") return "changes_requested";
  if (ev.approvedModel) return isSupersededApproval(ev.approvedModel) ? "superseded" : "approved";
  if (proposal?.status === "rejected") return "rejected";
  if (proposal?.status === "withdrawn") return "withdrawn";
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
  projectName: string | null;
  selectedByName: string | null;
  timeline: TimelineEvent[];
}

export interface TimelineEvent {
  type: string;
  timestamp: string;
  label: string;
  action?: string;
  /** Who did it, when known. */
  actorName?: string | null;
  /** The note or reason given with a decision state change. */
  note?: string;
}

const DECISION_EVENT_LABELS: Record<string, string> = {
  proposed: "Submitted for approval",
  approved: "Approved",
  rejected: "Rejected",
  changes_requested: "Changes requested",
  withdrawn: "Withdrawn",
};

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

    if (options.projectId && ObjectId.isValid(options.projectId)) {
      filter.projectId = new ObjectId(options.projectId);
    }

    if (options.scenarioId) {
      Object.assign(filter, scenarioFilter(options.scenarioId));
    }

    if (options.search) {
      const searchRegex = { $regex: options.search, $options: "i" };
      filter.$or = [
        { name: searchRegex },
        { "recommendations.projectName": searchRegex },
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
        benchmarkName: shownRecordName(ev.name),
        projectName: recs?.projectName ?? null,
        scenarioId: ev.scenarioId || null,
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

    const [modelNames, datasetName, projectName, selectedByName] =
      await Promise.all([
        this.resolveModelNames(benchmark.modelIds),
        benchmark.datasetId ? this.resolveDatasetName(benchmark.datasetId) : Promise.resolve(null),
        Promise.resolve(benchmark.recommendations?.projectName ?? null),
        benchmark.recommendations?.selectedBy
          ? this.resolveUserName(benchmark.recommendations.selectedBy)
          : Promise.resolve(null),
      ]);

    const timeline = await this.buildTimeline(benchmark);

    return {
      benchmark,
      modelNames,
      datasetName,
      projectName,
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

  private async resolveUserNames(userIds: ObjectId[]): Promise<Record<string, string>> {
    if (userIds.length === 0) return {};
    const users = await this.db
      .collection(AUTH_COLLECTIONS.users)
      .find({ _id: { $in: userIds } }, { projection: { name: 1, email: 1 } })
      .toArray();
    return Object.fromEntries(
      users.map((user) => [user._id.toString(), (user.name as string) || (user.email as string) || "Member"]),
    );
  }

  /** Display name of a catalog model id (an ObjectId or an inference id). */
  private async resolveCatalogModelName(modelId: string): Promise<string | null> {
    const filter = ObjectId.isValid(modelId) ? { _id: new ObjectId(modelId) } : { inferenceId: modelId };
    const model = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .findOne(filter as Filter<Record<string, unknown>>, { projection: { displayName: 1 } });
    return (model?.displayName as string | undefined) ?? null;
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
      label: benchmark.kind === "decision" ? "Model chosen without a dataset test" : "Dataset test created",
    });

    if (benchmark.startedAt) {
      events.push({
        type: "started",
        timestamp: benchmark.startedAt.toISOString(),
        label: "Dataset test started",
      });
    }

    if (benchmark.completedAt) {
      events.push({
        type: "completed",
        timestamp: benchmark.completedAt.toISOString(),
        label: "Dataset test completed",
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
    // The decision's own history carries every state change with its actor and note; when it is
    // there, it replaces the matching audit entries (older decisions only have the audit trail).
    const history = benchmark.recommendation?.history ?? [];
    const names = await this.resolveUserNames(history.map((event) => event.actorId));
    let resubmitted = false;
    for (const [index, event] of history.entries()) {
      const again = event.status === "proposed" && resubmitted;
      if (event.status === "proposed") resubmitted = true;
      const next = history[index + 1];
      const previous = history[index - 1];
      // Finalized without an approver: both steps are saved with one submission.
      const finalized = event.status === "proposed" && next?.status === "approved" && next.actorId.equals(event.actorId);
      const ownApproval = event.status === "approved" && previous?.status === "proposed" && previous.actorId.equals(event.actorId);
      events.push({
        type: "decision",
        timestamp: event.at.toISOString(),
        label: finalized ? "Chosen" : ownApproval ? "Self-approved"
          : again ? "Resubmitted for approval" : DECISION_EVENT_LABELS[event.status] ?? event.status,
        action: `decision.${event.status}`,
        actorName: names[event.actorId.toString()] ?? null,
        ...(event.note ? { note: event.note } : {}),
      });
    }
    const replacedAt = benchmark.approvedModel?.supersededAt;
    if (replacedAt) {
      const by = benchmark.approvedModel?.supersededBy;
      const approver = by ? (await this.resolveUserNames([by.approvedBy]))[by.approvedBy.toString()] : null;
      const modelName = by ? await this.resolveCatalogModelName(by.modelId) : null;
      events.push({
        type: "decision",
        timestamp: replacedAt.toISOString(),
        label: "Replaced by a newer approval",
        action: "decision.superseded",
        actorName: approver ?? null,
        note: `${modelName ?? by?.modelId ?? "Another model"} was approved for the same scenario in this project.`,
      });
    }
    if (history.length > 0) {
      for (const action of ["benchmark.recommendation.submit", "benchmark.recommendation.approve", "benchmark.recommendation.reject"]) {
        governanceActions.delete(action);
      }
    }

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
    "quickcompare.winner": "Model chosen in a comparison",
    "benchmark.recommendation.accept": "Model approved",
    "benchmark.recommendation.submit": "Model submitted for approval",
    "benchmark.recommendation.approve": "Model decision approved",
    "benchmark.recommendation.reject": "Model decision rejected",
    "benchmark.recommendation.request_changes": "Changes requested",
    "benchmark.recommendation.resubmit": "Resubmitted for approval",
    "benchmark.recommendation.withdraw": "Decision withdrawn",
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
