import { type Db, type Filter, ObjectId } from "mongodb";
import {
  EVALUATIONS_COLLECTION,
  type EvaluationDocument,
} from "./evaluation.schema";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../model-registry/model-registry.schema";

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
  selectedBy: string | null;
  selectedAt: string | null;
  overrideReason: string | null;
  evaluationSummary: EvaluationDocument["summary"] | null;
  teamId: string;
  createdAt: string;
  completedAt: string | null;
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
  type: "created" | "started" | "completed" | "recommendation_generated" | "selection_made";
  timestamp: string;
  label: string;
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

    const timeline = this.buildTimeline(evaluation);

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

  private buildTimeline(evaluation: EvaluationDocument): TimelineEvent[] {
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

    if (evaluation.recommendations?.selectedAt) {
      const tier = evaluation.recommendations.selectedTier ?? "unknown";
      events.push({
        type: "selection_made",
        timestamp: evaluation.recommendations.selectedAt.toISOString(),
        label: `${tier.charAt(0).toUpperCase() + tier.slice(1)} tier selected`,
      });
    }

    events.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    return events;
  }
}
