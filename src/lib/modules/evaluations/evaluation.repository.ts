import { type Db, ObjectId } from "mongodb";
import {
  EVALUATIONS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
  type EvaluationDocument,
  type EvaluationResultDocument,
  type EvaluationStatus,
  type EvaluationSummary,
  type CreateEvaluationInput,
  type SharedWith,
} from "./evaluation.schema";

export class EvaluationRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  // ── Evaluation CRUD ───────────────────────────────────────────────

  async findByTeam(
    teamId: ObjectId,
    status?: EvaluationStatus,
  ): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({ organizationId: this.orgId, teamId, ...(status ? { status } : {}) })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByProject(
    projectId: ObjectId,
    status?: EvaluationStatus,
  ): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({ organizationId: this.orgId, projectId, ...(status ? { status } : {}) })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findAll(status?: EvaluationStatus): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({ organizationId: this.orgId, ...(status ? { status } : {}) })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByPreset(
    presetId: ObjectId,
    status?: EvaluationStatus,
  ): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        presetId,
        ...(status ? { status } : {}),
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async create(
    input: CreateEvaluationInput,
    createdBy: ObjectId,
  ): Promise<EvaluationDocument> {
    const now = new Date();

    const doc: Omit<EvaluationDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: new ObjectId(input.teamId),
      name: input.name,
      datasetId: new ObjectId(input.datasetId),
      datasetVersion: input.datasetVersion,
      modelIds: input.modelIds.map((id) => new ObjectId(id)),
      config: {
        metrics: input.config.metrics,
        runsPerSample: input.config.runsPerSample,
        inferenceSettings: input.config.inferenceSettings,
      },
      runMode: input.runMode ?? "full",
      evaluationPreset: input.evaluationPreset ?? "balanced",
      options: {
        enableConfidenceScoring: input.options?.enableConfidenceScoring ?? true,
        trackLatencyBreakdown: input.options?.trackLatencyBreakdown ?? true,
        storeRawOutputs: input.options?.storeRawOutputs ?? true,
        continuousEvaluation: input.options?.continuousEvaluation,
      },
      status: "queued",
      progress: { completed: 0, total: 0 },
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.projectId) {
      doc.projectId = new ObjectId(input.projectId);
    }
    if (input.description) {
      doc.description = input.description;
    }
    if (input.presetId) {
      doc.presetId = new ObjectId(input.presetId);
    }
    if (input.scenarioId) {
      doc.scenarioId = input.scenarioId;
    }
    if (input.triggeredByDriftAlertId) {
      doc.triggeredByDriftAlertId = new ObjectId(
        input.triggeredByDriftAlertId,
      );
    }
    if (input.config.temperature !== undefined) {
      doc.config.temperature = input.config.temperature;
    }

    const result = await this.db
      .collection(EVALUATIONS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as EvaluationDocument;
  }

  async updateStatus(
    id: ObjectId,
    status: EvaluationStatus,
    extra?: Partial<Pick<EvaluationDocument, "startedAt" | "completedAt" | "progress">>,
  ): Promise<EvaluationDocument | null> {
    const setFields: Record<string, unknown> = {
      status,
      updatedAt: new Date(),
    };
    if (extra?.startedAt) setFields.startedAt = extra.startedAt;
    if (extra?.completedAt) setFields.completedAt = extra.completedAt;
    if (extra?.progress) setFields.progress = extra.progress;

    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async saveSummary(
    id: ObjectId,
    summary: EvaluationSummary,
  ): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: { summary, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async saveRecommendations(
    id: ObjectId,
    recommendations: EvaluationDocument["recommendations"],
  ): Promise<void> {
    await this.db
      .collection(EVALUATIONS_COLLECTION)
      .updateOne(
        { _id: id, organizationId: this.orgId },
        { $set: { recommendations, updatedAt: new Date() } },
      );
  }

  async selectRecommendation(
    id: ObjectId,
    tier: NonNullable<EvaluationDocument["recommendations"]>["selectedTier"],
    selectedBy: ObjectId,
    reason?: string,
  ): Promise<EvaluationDocument | null> {
    const setFields: Record<string, unknown> = {
      "recommendations.selectedTier": tier,
      "recommendations.selectedBy": selectedBy,
      "recommendations.selectedAt": new Date(),
      updatedAt: new Date(),
    };

    if (reason) {
      setFields["recommendations.overrideReason"] = reason;
    }

    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  // ── Sharing ─────────────────────────────────────────────────────

  async addSharedWith(
    evaluationId: ObjectId,
    entries: SharedWith[],
  ): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: evaluationId, organizationId: this.orgId },
        {
          $addToSet: { sharedWith: { $each: entries } },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after" },
      );
  }

  async getSharedWith(evaluationId: ObjectId): Promise<SharedWith[]> {
    const doc = await this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOne(
        { _id: evaluationId, organizationId: this.orgId },
        { projection: { sharedWith: 1 } },
      );

    return doc?.sharedWith ?? [];
  }

  async findSharedWithUser(userId: ObjectId): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        "sharedWith.userId": userId,
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  // ── Result documents ──────────────────────────────────────────────

  async saveResults(
    results: Omit<EvaluationResultDocument, "_id">[],
  ): Promise<number> {
    if (results.length === 0) return 0;

    const res = await this.db
      .collection(EVALUATION_RESULTS_COLLECTION)
      .insertMany(results);

    return res.insertedCount;
  }

  async hasResults(evaluationId: ObjectId): Promise<boolean> {
    const count = await this.db
      .collection(EVALUATION_RESULTS_COLLECTION)
      .countDocuments({ evaluationId, organizationId: this.orgId }, { limit: 1 });
    return count > 0;
  }

  async getResults(
    evaluationId: ObjectId,
    skip = 0,
    limit = 100,
  ): Promise<{ results: EvaluationResultDocument[]; total: number }> {
    const col =
      this.db.collection<EvaluationResultDocument>(
        EVALUATION_RESULTS_COLLECTION,
      );

    const [results, total] = await Promise.all([
      col
        .find({ evaluationId, organizationId: this.orgId })
        .sort({ modelId: 1, sampleIndex: 1, runIndex: 1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      col.countDocuments({ evaluationId, organizationId: this.orgId }),
    ]);

    return { results, total };
  }

  async deleteResultsByEvaluation(evaluationId: ObjectId): Promise<number> {
    const result = await this.db
      .collection(EVALUATION_RESULTS_COLLECTION)
      .deleteMany({ evaluationId, organizationId: this.orgId });

    return result.deletedCount;
  }

  // ── Aggregates ────────────────────────────────────────────────────

  async countThisMonth(): Promise<number> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    return this.db
      .collection(EVALUATIONS_COLLECTION)
      .countDocuments({
        organizationId: this.orgId,
        createdAt: { $gte: startOfMonth },
      });
  }

  /** Clears `acceptedForPresetId` on any evaluation previously marked for this preset. */
  async clearAcceptedForPresetForPreset(presetId: ObjectId): Promise<void> {
    await this.db.collection(EVALUATIONS_COLLECTION).updateMany(
      { organizationId: this.orgId, acceptedForPresetId: presetId },
      {
        $unset: { acceptedForPresetId: "" },
        $set: { updatedAt: new Date() },
      },
    );
  }

  async setAcceptedForPreset(
    evaluationId: ObjectId,
    presetId: ObjectId,
  ): Promise<void> {
    await this.db.collection(EVALUATIONS_COLLECTION).updateOne(
      { _id: evaluationId, organizationId: this.orgId },
      {
        $set: { acceptedForPresetId: presetId, updatedAt: new Date() },
      },
    );
  }
}
