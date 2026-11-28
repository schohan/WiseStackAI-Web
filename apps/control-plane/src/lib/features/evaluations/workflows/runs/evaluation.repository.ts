import { createHash } from "node:crypto";
import { type Db, ObjectId, type Document, type Filter } from "mongodb";
import {
  EVALUATIONS_COLLECTION,
  EVALUATION_ARTIFACTS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
  EVALUATION_TRACES_COLLECTION,
  type EvaluationDocument,
  type EvaluationArtifactDocument,
  type EvaluationResultDocument,
  type EvaluationResultFilters,
  type EvaluationStatus,
  type EvaluationSummary,
  type EvaluationTraceDocument,
  type EvaluationTraceEvent,
  type EvaluationTraceFilters,
  type CreateEvaluationInput,
  type UpdateEvaluationInput,
  type CreateEvaluationRunInput,
  type SharedWith,
  type EvaluationKind,
  type EvaluationRunTrigger,
} from "./evaluation.schema";
import type {
  EvaluationCanonicalDatasetLink,
  EvaluationChampionSelection,
  EvaluationChampionProposal,
  EvaluationBaseline,
  EvaluationDataPolicy,
  EvaluationGovernanceDecision,
  EvaluationDriftWatchConfig,
} from "./evaluation-governance.schema";
import {
  DRIFT_ALERTS_COLLECTION,
  DRIFT_WATCH_SNAPSHOTS_COLLECTION,
} from "../../../drift/workflows/watch/drift.schema";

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
    kind?: EvaluationKind,
  ): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        presetId,
        ...(status ? { status } : {}),
        ...(kind ? { kind } : {}),
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findDefinitionsByPreset(
    presetId: ObjectId,
    status?: EvaluationStatus,
  ): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        presetId,
        $or: [{ kind: "definition" }, { kind: { $exists: false }, status: "draft" }],
        ...(status ? { status } : { status: { $ne: "archived" as const } }),
      })
      .sort({ updatedAt: -1 })
      .toArray();
  }

  async findRunsForDefinition(
    definitionId: ObjectId,
  ): Promise<EvaluationDocument[]> {
    const byKind = await this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        kind: "run",
        definitionId,
      })
      .sort({ createdAt: -1 })
      .toArray();

    if (byKind.length > 0) return byKind;

    const legacy = await this.findById(definitionId);
    if (legacy && !legacy.kind && legacy.status !== "draft") {
      return [legacy];
    }
    return [];
  }

  async findRunsByDefinitionIds(
    definitionIds: ObjectId[],
  ): Promise<EvaluationDocument[]> {
    if (definitionIds.length === 0) return [];
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        kind: "run",
        definitionId: { $in: definitionIds },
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
    const isDraft = input.draft === true;

    const doc: Omit<EvaluationDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: new ObjectId(input.teamId),
      name: input.name,
      ...(input.sourceMatch ? { sourceMatch: input.sourceMatch } : {}),
      modelIds: (input.modelIds ?? []).map((id) => new ObjectId(id)),
      status: isDraft ? "draft" : "queued",
      kind: isDraft ? "definition" : "run",
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (!isDraft) {
      doc.datasetId = new ObjectId(input.datasetId!);
      doc.datasetVersion = input.datasetVersion ?? 1;
      doc.config = {
        metrics: input.config!.metrics,
        runsPerSample: input.config!.runsPerSample,
        inferenceSettings: input.config!.inferenceSettings,
        seed: input.config!.seed,
        concurrency: input.config!.concurrency,
        budget: input.config!.budget,
        timeoutSeconds: input.config!.timeoutSeconds,
        maxRetries: input.config!.maxRetries,
        parameters: input.config!.parameters,
        ...(input.config?.judge ? { judge: input.config.judge } : {}),
      };
      doc.runMode = input.runMode ?? "full";
      doc.evaluationPreset = input.evaluationPreset ?? "balanced";
      doc.options = {
        enableConfidenceScoring: input.options?.enableConfidenceScoring ?? true,
        trackLatencyBreakdown: input.options?.trackLatencyBreakdown ?? true,
        storeRawOutputs: input.options?.storeRawOutputs ?? true,
        continuousEvaluation: input.options?.continuousEvaluation,
      };
      doc.progress = { completed: 0, total: 0 };
      if (input.config?.temperature !== undefined) {
        doc.config!.temperature = input.config.temperature;
      }
    }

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
    if (input.requirements) {
      doc.requirements = input.requirements;
    }
    if (input.shortlistedModelIds?.length) {
      doc.shortlistedModelIds = input.shortlistedModelIds.map(String);
    }
    if (input.triggeredByDriftAlertId) {
      doc.triggeredByDriftAlertId = new ObjectId(
        input.triggeredByDriftAlertId,
      );
    }
    if (input.runTrigger) {
      doc.runTrigger = input.runTrigger;
    }
    if (input.definitionId && ObjectId.isValid(input.definitionId)) {
      doc.definitionId = new ObjectId(input.definitionId);
    }

    const result = await this.db
      .collection(EVALUATIONS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as EvaluationDocument;
  }

  async createCopyDraft(
    definition: EvaluationDocument,
    source: EvaluationDocument,
    copiedFrom: NonNullable<EvaluationDocument["copiedFrom"]>,
    createdBy: ObjectId,
  ): Promise<EvaluationDocument> {
    const now = new Date();
    const modelIds = source.kind === "run"
      ? source.modelIds
      : source.shortlistedModelIds?.length
        ? source.shortlistedModelIds.map((id) => new ObjectId(id))
        : source.modelIds;
    const options = source.options;
    const doc: Omit<EvaluationDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: definition.teamId,
      projectId: definition.projectId,
      presetId: definition.presetId,
      kind: "definition",
      status: "draft",
      name: `${source.name.slice(0, 113).trimEnd()} (copy)`,
      description: source.description,
      scenarioId: source.scenarioId,
      requirements: source.requirements,
      datasetId: source.datasetId,
      datasetVersion: source.datasetVersion,
      modelIds,
      shortlistedModelIds: modelIds.map((id) => id.toString()),
      defaultConfig: source.kind === "run" ? source.config : source.defaultConfig ?? source.config,
      runMode: source.runMode,
      evaluationPreset: source.evaluationPreset,
      options: options ? {
        enableConfidenceScoring: options.enableConfidenceScoring,
        trackLatencyBreakdown: options.trackLatencyBreakdown,
        storeRawOutputs: options.storeRawOutputs,
      } : undefined,
      dataPolicy: source.dataPolicy,
      copiedFrom,
      createdBy,
      createdAt: now,
      updatedAt: now,
    };
    const result = await this.db.collection(EVALUATIONS_COLLECTION).insertOne(doc);
    return { _id: result.insertedId, ...doc };
  }

  async createRunFromDefinition(
    definition: EvaluationDocument,
    input: CreateEvaluationRunInput,
    createdBy: ObjectId,
  ): Promise<EvaluationDocument> {
    const now = new Date();
    const modelIds =
      definition.shortlistedModelIds?.length
        ? definition.shortlistedModelIds
        : definition.modelIds.map((id) => id.toString());

    const config = input.config ?? definition.defaultConfig;
    if (!config) {
      throw new Error("Run config is required");
    }

    const doc: Omit<EvaluationDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: definition.teamId,
      kind: "run",
      definitionId: definition._id,
      name: definition.name,
      description: definition.description,
      presetId: definition.presetId,
      scenarioId: definition.scenarioId,
      requirements: definition.requirements,
      shortlistedModelIds: definition.shortlistedModelIds,
      datasetId: definition.datasetId,
      datasetVersion: definition.datasetVersion,
      modelIds: modelIds.map((id) => new ObjectId(id)),
      config: {
        metrics: config.metrics,
        runsPerSample: config.runsPerSample,
        temperature: config.temperature,
        inferenceSettings: config.inferenceSettings,
        seed: config.seed,
        concurrency: config.concurrency,
        budget: config.budget,
        timeoutSeconds: config.timeoutSeconds,
        maxRetries: config.maxRetries,
        parameters: config.parameters,
        ...(config.judge ? { judge: config.judge } : {}),
      },
      runMode: definition.runMode ?? "full",
      evaluationPreset: definition.evaluationPreset ?? "balanced",
      options: definition.options ?? {
        enableConfidenceScoring: true,
        trackLatencyBreakdown: true,
        storeRawOutputs: true,
      },
      runTrigger: input.trigger ?? "initial",
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      status: "queued",
      progress: { completed: 0, total: 0 },
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (definition.projectId) {
      doc.projectId = definition.projectId;
    }
    if (definition.baseline) doc.baseline = definition.baseline;
    if (definition.dataPolicy) doc.dataPolicy = definition.dataPolicy;
    if (input.triggeredByDriftAlertId) {
      doc.triggeredByDriftAlertId = new ObjectId(input.triggeredByDriftAlertId);
    }

    const result = await this.db
      .collection(EVALUATIONS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as EvaluationDocument;
  }

  async archiveDefinition(
    id: ObjectId,
    statusBeforeArchive: "draft" | "active",
  ): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        {
          _id: id,
          organizationId: this.orgId,
          status: { $in: ["draft", "active"] },
        },
        {
          $set: {
            status: "archived",
            statusBeforeArchive,
            kind: "definition",
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async restoreDefinition(
    id: ObjectId,
    status: "draft" | "active",
  ): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId, status: "archived" },
        {
          $set: { status, kind: "definition", updatedAt: new Date() },
          $unset: { statusBeforeArchive: "" },
        },
        { returnDocument: "after" },
      );
  }

  async deleteDefinitionCascade(definitionId: ObjectId): Promise<boolean> {
    const definition = await this.findById(definitionId);
    if (!definition) return false;

    const runs = await this.findRunsForDefinition(definitionId);
    const ids = new Map<string, ObjectId>();
    ids.set(definitionId.toString(), definitionId);
    for (const run of runs) {
      if (!run._id.equals(definitionId)) {
        ids.set(run._id.toString(), run._id);
      }
    }
    const idList = [...ids.values()];

    await this.db.collection(EVALUATION_RESULTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      evaluationId: { $in: idList },
    });
    await this.db.collection(EVALUATION_TRACES_COLLECTION).deleteMany({
      organizationId: this.orgId,
      evaluationId: { $in: idList },
    });
    await this.db.collection(EVALUATION_ARTIFACTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      evaluationId: { $in: idList },
    });
    await this.db.collection(DRIFT_ALERTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      evaluationId: { $in: idList },
    });
    await this.db.collection(DRIFT_WATCH_SNAPSHOTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      evaluationId: { $in: idList },
    });
    const result = await this.db.collection(EVALUATIONS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      _id: { $in: idList },
    });
    return result.deletedCount > 0;
  }

  async activateDefinition(id: ObjectId): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId, kind: "definition" },
        { $set: { status: "active", updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async update(
    id: ObjectId,
    input: UpdateEvaluationInput,
  ): Promise<EvaluationDocument | null> {
    const setFields: Record<string, unknown> = { updatedAt: new Date() };
    const unsetFields: Record<string, ""> = {};

    if (input.name !== undefined) setFields.name = input.name;
    if (input.description !== undefined) setFields.description = input.description;
    if (input.scenarioId !== undefined) setFields.scenarioId = input.scenarioId;
    if (input.shortlistedModelIds !== undefined) {
      setFields.shortlistedModelIds = input.shortlistedModelIds;
    }
    if (input.datasetId !== undefined) {
      setFields.datasetId = new ObjectId(input.datasetId);
    }
    if (input.datasetVersion !== undefined) {
      setFields.datasetVersion = input.datasetVersion;
    }
    if (input.modelIds !== undefined) {
      setFields.modelIds = input.modelIds.map((mid) => new ObjectId(mid));
    }
    if (input.requirements !== undefined) {
      for (const [key, value] of Object.entries(input.requirements)) {
        if (value !== undefined) {
          setFields[`requirements.${key}`] = value;
        }
      }
    }
    if (input.driftWatch !== undefined) {
      if (input.driftWatch === null) {
        unsetFields.driftWatch = "";
      } else {
        setFields.driftWatch = input.driftWatch;
      }
    }
    if (input.defaultConfig !== undefined) {
      setFields.defaultConfig = input.defaultConfig;
    }
    if (input.status !== undefined) {
      setFields.status = input.status;
    }

    const updateDoc: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) {
      updateDoc.$unset = unsetFields;
    }

    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        updateDoc,
        { returnDocument: "after" },
      );
  }

  async setCanonicalDataset(
    id: ObjectId,
    link: EvaluationCanonicalDatasetLink | null,
  ): Promise<EvaluationDocument | null> {
    if (link === null) {
      return this.db
        .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { canonicalDataset: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            canonicalDataset: link,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async setChampionSelection(
    id: ObjectId,
    selection: EvaluationChampionSelection | null,
  ): Promise<EvaluationDocument | null> {
    if (selection === null) {
      return this.db
        .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { championSelection: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            championSelection: selection,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async setChampionProposal(
    id: ObjectId,
    proposal: EvaluationChampionProposal,
  ): Promise<EvaluationDocument | null> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: { championProposal: proposal, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async setDriftWatch(
    id: ObjectId,
    config: EvaluationDriftWatchConfig | null,
  ): Promise<EvaluationDocument | null> {
    if (config === null) {
      return this.db
        .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { driftWatch: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            driftWatch: config,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async setGovernance(
    id: ObjectId,
    patch: { baseline?: EvaluationBaseline; dataPolicy?: EvaluationDataPolicy },
  ): Promise<EvaluationDocument | null> {
    return this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).findOneAndUpdate(
      { _id: id, organizationId: this.orgId, kind: "definition" },
      { $set: { ...patch, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  }

  async saveGovernanceDecision(
    id: ObjectId,
    decision: EvaluationGovernanceDecision,
  ): Promise<void> {
    await this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { governanceDecision: decision, updatedAt: new Date() } },
    );
  }

  async findRunByIdempotencyKey(
    definitionId: ObjectId,
    key: string,
  ): Promise<EvaluationDocument | null> {
    return this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).findOne({
      organizationId: this.orgId,
      definitionId,
      idempotencyKey: key,
    });
  }

  async findWithDriftWatchEnabled(
    presetId: ObjectId,
  ): Promise<EvaluationDocument[]> {
    return this.db
      .collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        presetId,
        "driftWatch.enabled": true,
      })
      .toArray();
  }

  async setModelSnapshots(
    id: ObjectId,
    modelSnapshots: NonNullable<EvaluationDocument["modelSnapshots"]>,
  ): Promise<void> {
    await this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { modelSnapshots, updatedAt: new Date() } },
    );
  }

  async setJudgeSnapshot(
    id: ObjectId,
    judgeSnapshot: NonNullable<EvaluationDocument["judgeSnapshot"]>,
  ): Promise<void> {
    await this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { judgeSnapshot, updatedAt: new Date() } },
    );
  }

  async setRunBilling(
    id: ObjectId,
    billingRoutes: NonNullable<EvaluationDocument["billingRoutes"]>,
    spendActorId: ObjectId,
    modelSnapshots?: EvaluationDocument["modelSnapshots"],
  ): Promise<void> {
    await this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      {
        $set: {
          billingRoutes,
          spendActorId,
          ...(modelSnapshots ? { modelSnapshots } : {}),
          updatedAt: new Date(),
        },
      },
    );
  }

  async updateStatus(
    id: ObjectId,
    status: EvaluationStatus,
    extra?: Partial<
      Pick<
        EvaluationDocument,
        | "startedAt"
        | "completedAt"
        | "progress"
        | "errorMessage"
        | "failureCode"
        | "failureDetail"
        | "failureSource"
      >
    >,
  ): Promise<EvaluationDocument | null> {
    const setFields: Record<string, unknown> = {
      status,
      updatedAt: new Date(),
    };
    if (extra?.startedAt) setFields.startedAt = extra.startedAt;
    if (extra?.completedAt) setFields.completedAt = extra.completedAt;
    if (extra?.progress) setFields.progress = extra.progress;
    if (extra?.errorMessage) setFields.errorMessage = extra.errorMessage;
    if (extra?.failureCode) setFields.failureCode = extra.failureCode;
    if (extra?.failureDetail) setFields.failureDetail = extra.failureDetail;
    if (extra?.failureSource) setFields.failureSource = extra.failureSource;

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
    selectionReason?: string,
    overrideReason?: string,
  ): Promise<EvaluationDocument | null> {
    const setFields: Record<string, unknown> = {
      "recommendations.selectedTier": tier,
      "recommendations.selectedBy": selectedBy,
      "recommendations.selectedAt": new Date(),
      updatedAt: new Date(),
    };

    if (selectionReason) setFields["recommendations.selectionReason"] = selectionReason;
    if (overrideReason) setFields["recommendations.overrideReason"] = overrideReason;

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
      .collection<EvaluationResultDocument>(EVALUATION_RESULTS_COLLECTION)
      .bulkWrite(
        results.map((result) => {
          const { createdAt, ...fields } = result;
          return {
            updateOne: {
              filter: {
                organizationId: this.orgId,
                evaluationId: result.evaluationId,
                modelId: result.modelId,
                caseId: result.caseId,
                attempt: result.attempt,
              },
              update: {
                $set: { ...fields, updatedAt: new Date() },
                $setOnInsert: { createdAt },
              },
              upsert: true,
            },
          };
        }),
        { ordered: false },
      );

    return res.upsertedCount + res.modifiedCount;
  }

  async saveTraceEvents(
    id: ObjectId,
    events: EvaluationTraceEvent[],
  ): Promise<number> {
    if (events.length === 0) return 0;
    const now = new Date();
    const traces = events.map((event) => toTraceDocument(this.orgId, id, event, now));
    const artifacts = traces.flatMap((trace) => toArtifactDocuments(trace, now));
    const traceResult = await this.db
      .collection<EvaluationTraceDocument>(EVALUATION_TRACES_COLLECTION)
      .bulkWrite(
        traces.map((trace) => ({
          updateOne: {
            filter: {
              organizationId: this.orgId,
              evaluationId: id,
              eventKey: trace.eventKey,
            },
            update: { $setOnInsert: trace },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    if (artifacts.length > 0) {
      await this.db
        .collection<EvaluationArtifactDocument>(EVALUATION_ARTIFACTS_COLLECTION)
        .bulkWrite(
          artifacts.map((artifact) => ({
            updateOne: {
              filter: {
                organizationId: this.orgId,
                evaluationId: id,
                artifactKey: artifact.artifactKey,
              },
              update: { $setOnInsert: artifact },
              upsert: true,
            },
          })),
          { ordered: false },
        );
    }
    return traceResult.upsertedCount;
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
    filters: EvaluationResultFilters = {},
  ): Promise<{ results: EvaluationResultDocument[]; total: number }> {
    const col =
      this.db.collection<EvaluationResultDocument>(
        EVALUATION_RESULTS_COLLECTION,
      );

    const query: Filter<EvaluationResultDocument> = {
      organizationId: this.orgId,
      evaluationId,
      ...(filters.modelId ? { modelId: filters.modelId } : {}),
      ...(filters.tags?.length ? { tags: { $all: filters.tags } } : {}),
      ...(filters.status ? { attemptState: filters.status } : {}),
      ...(filters.scoreMetric && filters.minScore != null
        ? { [`scores.${filters.scoreMetric}`]: { $gte: filters.minScore } }
        : {}),
      ...metadataFilter("caseMetadata", filters.metadataKey, filters.metadataValue),
    };
    const [results, total] = await Promise.all([
      col
        .find(query)
        .sort({ modelId: 1, caseId: 1, attempt: 1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      col.countDocuments(query),
    ]);

    return { results, total };
  }

  async getTraceEvents(
    evaluationId: ObjectId,
    skip = 0,
    limit = 100,
    filters: EvaluationTraceFilters = {},
  ): Promise<{ traces: EvaluationTraceDocument[]; total: number }> {
    const col = this.db.collection<EvaluationTraceDocument>(EVALUATION_TRACES_COLLECTION);
    const query: Filter<EvaluationTraceDocument> = {
      organizationId: this.orgId,
      evaluationId,
      ...(filters.modelId ? { modelId: filters.modelId } : {}),
      ...(filters.tags?.length ? { tags: { $all: filters.tags } } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.eventType ? { eventType: filters.eventType } : {}),
      ...metadataFilter("metadata", filters.metadataKey, filters.metadataValue),
    };
    const [traces, total] = await Promise.all([
      col.find(query).sort({ timestamp: 1, eventKey: 1 }).skip(skip).limit(limit).toArray(),
      col.countDocuments(query),
    ]);
    return { traces, total };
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

}

function metadataFilter(
  field: "caseMetadata" | "metadata",
  key?: string,
  value?: string,
): Filter<Document> {
  if (!key || value === undefined) return {};
  return { [`${field}.${key}`]: value };
}

function toTraceDocument(
  organizationId: ObjectId,
  evaluationId: ObjectId,
  event: EvaluationTraceEvent,
  createdAt: Date,
): Omit<EvaluationTraceDocument, "_id"> {
  const payload = event.payload ?? {};
  const modelId = readObjectId(payload.model_id ?? payload.modelId);
  const tags = stringArray(payload.tags);
  const metadata = objectValue(payload.metadata);
  const status = stringValue(payload.status);
  const eventKey = digest({
    eventType: event.event_type,
    timestamp: event.timestamp,
    stepId: event.step_id,
    parentStepId: event.parent_step_id,
    payload,
  });
  return {
    organizationId,
    evaluationId,
    eventKey,
    eventType: event.event_type,
    timestamp: new Date(event.timestamp),
    ...(event.step_id ? { stepId: event.step_id } : {}),
    ...(event.parent_step_id ? { parentStepId: event.parent_step_id } : {}),
    ...(modelId ? { modelId } : {}),
    tags,
    metadata,
    ...(status ? { status } : {}),
    ...(Object.keys(payload).length ? { payload } : {}),
    createdAt,
  };
}

function toArtifactDocuments(
  trace: Omit<EvaluationTraceDocument, "_id">,
  createdAt: Date,
): Omit<EvaluationArtifactDocument, "_id">[] {
  const raw = trace.payload?.artifacts ?? trace.payload?.artifact;
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return values.flatMap((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const artifact = value as Record<string, unknown>;
    const type = stringValue(artifact.type) ?? "artifact";
    return [{
      organizationId: trace.organizationId,
      evaluationId: trace.evaluationId,
      artifactKey: digest({ traceEventKey: trace.eventKey, index, artifact }),
      traceEventKey: trace.eventKey,
      type,
      ...(stringValue(artifact.name) ? { name: stringValue(artifact.name) } : {}),
      ...(stringValue(artifact.uri) ? { uri: stringValue(artifact.uri) } : {}),
      ...(stringValue(artifact.content_type) ? { contentType: stringValue(artifact.content_type) } : {}),
      metadata: objectValue(artifact.metadata),
      createdAt,
    }];
  });
}

function digest(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    return `{${Object.keys(row)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(row[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function readObjectId(value: unknown): ObjectId | undefined {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}
