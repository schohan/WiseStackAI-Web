import { type Db, type Filter, ObjectId } from "mongodb";
import {
  EVALUATIONS_COLLECTION,
  type EvaluationDocument,
} from "./evaluation.schema";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";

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
  evaluationId: string;
  evaluationName: string;
  presetName: string | null;
  datasetId: string;
  selectedModel: {
    modelId: string;
    modelName: string;
    providerName: string;
  } | null;
  tierChosen: string;
  /**
   * Approval state: `approved` once promoted to champion, `proposed` while
   * awaiting review, `rejected` after a rejection, `recorded` for selections
   * outside a workspace (no approval step).
   */
  decisionStatus: DecisionStatus;
  selectedBy: string | null;
  selectedAt: string | null;
  overrideReason: string | null;
  evaluationSummary: EvaluationDocument["summary"] | null;
  teamId: string;
  createdAt: string;
  completedAt: string | null;
}

export type DecisionStatus = "approved" | "proposed" | "rejected" | "recorded";

export function decisionStatusOf(ev: Pick<EvaluationDocument, "championSelection" | "championProposal">): DecisionStatus {
  const proposal = ev.championProposal;
  if (proposal?.status === "proposed") return "proposed";
  if (ev.championSelection) return "approved";
  if (proposal?.status === "rejected") return "rejected";
  return "recorded";
}

export interface DecisionHistoryResult {
  decisions: DecisionSummary[];
  total: number;
}

export interface DecisionDetail {
  evaluation: EvaluationDocument;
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
    const filter: Filter<EvaluationDocument> = {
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
      this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION);

    const [evaluations, total] = await Promise.all([
      col
        .find(filter)
        .sort({ "recommendations.selectedAt": -1 })
        .skip(options.offset)
        .limit(options.limit)
        .toArray(),
      col.countDocuments(filter),
    ]);

    const decisions: DecisionSummary[] = evaluations.map((ev) => {
      const recs = ev.recommendations;
      const selectedTier = recs?.selectedTier;
      const selectedRec = recs?.recommendations.find(
        (r) => r.tier === selectedTier,
      );

      return {
        evaluationId: ev._id.toString(),
        evaluationName: ev.name,
        presetName: recs?.presetName ?? null,
        datasetId: ev.datasetId.toString(),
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
        evaluationSummary: ev.summary ?? null,
        teamId: ev.teamId.toString(),
        createdAt: ev.createdAt.toISOString(),
        completedAt: ev.completedAt?.toISOString() ?? null,
      };
    });

    return { decisions, total };
  }

  async getDecisionDetail(
    evaluationId: ObjectId,
  ): Promise<DecisionDetail | null> {
    const evaluation = await this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOne({
        _id: evaluationId,
        organizationId: this.orgId,
        "recommendations.selectedTier": { $exists: true },
      });

    if (!evaluation) return null;

    const [modelNames, datasetName, presetName, selectedByName] =
      await Promise.all([
        this.resolveModelNames(evaluation.modelIds),
        this.resolveDatasetName(evaluation.datasetId),
        Promise.resolve(evaluation.recommendations?.presetName ?? null),
        evaluation.recommendations?.selectedBy
          ? this.resolveUserName(evaluation.recommendations.selectedBy)
          : Promise.resolve(null),
      ]);

    const timeline = await this.buildTimeline(evaluation);

    return {
      evaluation,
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
      .collection("user")
      .findOne({ _id: userId }, { projection: { name: 1, email: 1 } });

    if (!user) return null;
    return (user.name as string) ?? (user.email as string) ?? null;
  }

  private async buildTimeline(evaluation: EvaluationDocument): Promise<TimelineEvent[]> {
    const events: TimelineEvent[] = [];

    events.push({
      type: "created",
      timestamp: evaluation.createdAt.toISOString(),
      label: "Evaluation created",
    });

    if (evaluation.startedAt) {
      events.push({
        type: "started",
        timestamp: evaluation.startedAt.toISOString(),
        label: "Evaluation run started",
      });
    }

    if (evaluation.completedAt) {
      events.push({
        type: "completed",
        timestamp: evaluation.completedAt.toISOString(),
        label: "Evaluation completed",
      });
    }

    if (evaluation.recommendations?.generatedAt) {
      events.push({
        type: "recommendation_generated",
        timestamp: evaluation.recommendations.generatedAt.toISOString(),
        label: "Recommendations generated",
      });
    }

    const governanceActions = new Set([
      "recommendation.select",
      "modelmatcher.winner",
      "evaluation.champion.accept",
      "evaluation.champion.propose",
      "evaluation.champion.approve",
      "evaluation.champion.reject",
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
      { from: evaluation.createdAt, to: new Date(), limit: 200, offset: 0 },
    );
    for (const entry of auditEntries) {
      if (!governanceActions.has(entry.action)) continue;
      if (
        entry.resourceType === "evaluation" &&
        entry.resourceId?.toString() !== evaluation._id.toString()
      ) continue;
      events.push({
        type: entry.action.includes("champion")
          ? "champion"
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
    "modelmatcher.winner": "Model Matcher winner selected",
    "evaluation.champion.accept": "Champion model accepted",
    "evaluation.champion.propose": "Model submitted for approval",
    "evaluation.champion.approve": "Model decision approved",
    "evaluation.champion.reject": "Model decision rejected",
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
