import type { Recommendation } from "../../../../modules/recommendation-engine/recommendation.schema";
import { createHash } from "node:crypto";
import { type Db, ObjectId, type Document, type Filter } from "mongodb";
import {
  BENCHMARKS_COLLECTION,
  BENCHMARK_ARTIFACTS_COLLECTION,
  BENCHMARK_RESULTS_COLLECTION,
  BENCHMARK_TRACES_COLLECTION,
  type BenchmarkDocument,
  type BenchmarkSchedule,
  type BenchmarkArtifactDocument,
  type BenchmarkResultDocument,
  type BenchmarkResultFilters,
  type BenchmarkStatus,
  type BenchmarkSummary,
  type BenchmarkTraceDocument,
  type BenchmarkTraceEvent,
  type BenchmarkTraceFilters,
  type CreateBenchmarkInput,
  type UpdateBenchmarkInput,
  type CreateBenchmarkRunInput,
  type SharedWith,
  type BenchmarkKind,
  type BenchmarkRunTrigger,
} from "./benchmark.schema";
import type {
  BenchmarkCanonicalDatasetLink,
  BenchmarkApprovedModel,
  BenchmarkRecommendation,
  BenchmarkBaseline,
  BenchmarkDataPolicy,
  BenchmarkGovernanceDecision,
  BenchmarkDriftWatchConfig,
} from "./benchmark-governance.schema";
import {
  DRIFT_ALERTS_COLLECTION,
  DRIFT_WATCH_SNAPSHOTS_COLLECTION,
} from "../../../drift/workflows/watch/drift.schema";

/** Benchmark lists leave out decision records (kind "decision"): they hold no benchmark. */
const NOT_DECISION = { $ne: "decision" as const };

export class BenchmarkRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  // ── Benchmark CRUD ───────────────────────────────────────────────

  async findByTeam(
    teamId: ObjectId,
    status?: BenchmarkStatus,
  ): Promise<BenchmarkDocument[]> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({ organizationId: this.orgId, teamId, kind: NOT_DECISION, ...(status ? { status } : {}) })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findAll(status?: BenchmarkStatus): Promise<BenchmarkDocument[]> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({ organizationId: this.orgId, kind: NOT_DECISION, ...(status ? { status } : {}) })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByProject(
    projectId: ObjectId,
    status?: BenchmarkStatus,
    kind?: BenchmarkKind,
  ): Promise<BenchmarkDocument[]> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({
        organizationId: this.orgId,
        projectId,
        ...(status ? { status } : {}),
        kind: kind ?? NOT_DECISION,
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findDefinitionsByProject(
    projectId: ObjectId,
    status?: BenchmarkStatus,
  ): Promise<BenchmarkDocument[]> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({
        organizationId: this.orgId,
        projectId,
        $or: [{ kind: "definition" }, { kind: { $exists: false }, status: "draft" }],
        ...(status ? { status } : { status: { $ne: "archived" as const } }),
      })
      .sort({ updatedAt: -1 })
      .toArray();
  }

  /** Decisions made without a benchmark in this project (kind "decision"). */
  async findDecisionRecordsByProject(projectId: ObjectId, archived = false): Promise<BenchmarkDocument[]> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({
        organizationId: this.orgId,
        projectId,
        kind: "decision",
        status: archived ? "archived" : { $ne: "archived" as const },
      })
      .sort({ updatedAt: -1 })
      .toArray();
  }

  async findRunsForDefinition(
    definitionId: ObjectId,
  ): Promise<BenchmarkDocument[]> {
    const byKind = await this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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
  ): Promise<BenchmarkDocument[]> {
    if (definitionIds.length === 0) return [];
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({
        organizationId: this.orgId,
        kind: "run",
        definitionId: { $in: definitionIds },
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async create(
    input: CreateBenchmarkInput,
    createdBy: ObjectId,
  ): Promise<BenchmarkDocument> {
    const now = new Date();
    const isDraft = input.draft === true;

    const doc: Omit<BenchmarkDocument, "_id"> = {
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
      doc.benchmarkProject = input.benchmarkProject ?? "balanced";
      doc.options = {
        enableConfidenceScoring: input.options?.enableConfidenceScoring ?? true,
        trackLatencyBreakdown: input.options?.trackLatencyBreakdown ?? true,
        storeRawOutputs: input.options?.storeRawOutputs ?? true,
      };
      doc.progress = { completed: 0, total: 0 };
      if (input.config?.temperature !== undefined) {
        doc.config!.temperature = input.config.temperature;
      }
    }

    if (input.description) {
      doc.description = input.description;
    }
    if (input.projectId) {
      doc.projectId = new ObjectId(input.projectId);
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
    if (input.promptChoice !== undefined) {
      doc.promptChoice = input.promptChoice;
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
      .collection(BENCHMARKS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as BenchmarkDocument;
  }

  async createCopyDraft(
    definition: BenchmarkDocument,
    source: BenchmarkDocument,
    copiedFrom: NonNullable<BenchmarkDocument["copiedFrom"]>,
    createdBy: ObjectId,
  ): Promise<BenchmarkDocument> {
    const now = new Date();
    const modelIds = source.kind === "run"
      ? source.modelIds
      : source.shortlistedModelIds?.length
        ? source.shortlistedModelIds.map((id) => new ObjectId(id))
        : source.modelIds;
    const options = source.options;
    const doc: Omit<BenchmarkDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: definition.teamId,
      projectId: definition.projectId,
      kind: "definition",
      status: "draft",
      name: `${source.name.slice(0, 113).trimEnd()} (copy)`,
      description: source.description,
      scenarioId: source.scenarioId,
      requirements: source.requirements,
      // A copied run sends the prompt version that run sent; a copied benchmark keeps its choice.
      promptChoice: source.kind === "run"
        ? source.promptSnapshot
          ? { templateId: source.promptSnapshot.templateId, version: source.promptSnapshot.version }
          : null
        : source.promptChoice ?? null,
      datasetId: source.datasetId,
      datasetVersion: source.datasetVersion,
      modelIds,
      shortlistedModelIds: modelIds.map((id) => id.toString()),
      defaultConfig: source.kind === "run" ? source.config : source.defaultConfig ?? source.config,
      runMode: source.runMode,
      benchmarkProject: source.benchmarkProject,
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
    const result = await this.db.collection(BENCHMARKS_COLLECTION).insertOne(doc);
    return { _id: result.insertedId, ...doc };
  }

  /** The judge of the project's latest run that used one. */
  async lastJudgeModelId(projectId: ObjectId): Promise<string | null> {
    const run = await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOne(
      { organizationId: this.orgId, projectId, kind: "run", "config.judge.modelId": { $exists: true } },
      { sort: { createdAt: -1 }, projection: { "config.judge.modelId": 1 } },
    );
    return run?.config?.judge?.modelId ?? null;
  }

  async createRunFromDefinition(
    definition: BenchmarkDocument,
    input: CreateBenchmarkRunInput,
    createdBy: ObjectId,
  ): Promise<BenchmarkDocument> {
    const now = new Date();
    const modelIds =
      definition.shortlistedModelIds?.length
        ? definition.shortlistedModelIds
        : definition.modelIds.map((id) => id.toString());

    const config = input.config ?? definition.defaultConfig;
    if (!config) {
      throw new Error("Run config is required");
    }

    const doc: Omit<BenchmarkDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: definition.teamId,
      kind: "run",
      definitionId: definition._id,
      name: definition.name,
      description: definition.description,
      projectId: definition.projectId,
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
        caseLimit: config.caseLimit,
        runProfile: config.runProfile,
        ...(config.judge ? { judge: config.judge } : {}),
      },
      runMode: definition.runMode ?? "full",
      benchmarkProject: definition.benchmarkProject ?? "balanced",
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

    if (definition.baseline) doc.baseline = definition.baseline;
    if (definition.dataPolicy) doc.dataPolicy = definition.dataPolicy;
    if (input.triggeredByDriftAlertId) {
      doc.triggeredByDriftAlertId = new ObjectId(input.triggeredByDriftAlertId);
    }

    const result = await this.db
      .collection(BENCHMARKS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as BenchmarkDocument;
  }

  async archiveDefinition(
    id: ObjectId,
    statusBeforeArchive: "draft" | "active",
  ): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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
  ): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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

    await this.db.collection(BENCHMARK_RESULTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      benchmarkId: { $in: idList },
    });
    await this.db.collection(BENCHMARK_TRACES_COLLECTION).deleteMany({
      organizationId: this.orgId,
      benchmarkId: { $in: idList },
    });
    await this.db.collection(BENCHMARK_ARTIFACTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      benchmarkId: { $in: idList },
    });
    await this.db.collection(DRIFT_ALERTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      benchmarkId: { $in: idList },
    });
    await this.db.collection(DRIFT_WATCH_SNAPSHOTS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      benchmarkId: { $in: idList },
    });
    const result = await this.db.collection(BENCHMARKS_COLLECTION).deleteMany({
      organizationId: this.orgId,
      _id: { $in: idList },
    });
    return result.deletedCount > 0;
  }

  async activateDefinition(id: ObjectId): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId, kind: "definition" },
        { $set: { status: "active", updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async update(
    id: ObjectId,
    input: UpdateBenchmarkInput,
  ): Promise<BenchmarkDocument | null> {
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
    if (input.promptChoice !== undefined) {
      setFields.promptChoice = input.promptChoice;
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
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        updateDoc,
        { returnDocument: "after" },
      );
  }

  async setCanonicalDataset(
    id: ObjectId,
    link: BenchmarkCanonicalDatasetLink | null,
  ): Promise<BenchmarkDocument | null> {
    if (link === null) {
      return this.db
        .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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

  async setApprovedModel(
    id: ObjectId,
    selection: BenchmarkApprovedModel | null,
  ): Promise<BenchmarkDocument | null> {
    if (selection === null) {
      return this.db
        .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
        .findOneAndUpdate(
          { _id: id, organizationId: this.orgId },
          {
            $unset: { approvedModel: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
    }

    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        {
          $set: {
            approvedModel: selection,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  async setRecommendation(
    id: ObjectId,
    proposal: BenchmarkRecommendation,
  ): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: { recommendation: proposal, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async setDriftWatch(
    id: ObjectId,
    config: BenchmarkDriftWatchConfig | null,
  ): Promise<BenchmarkDocument | null> {
    if (config === null) {
      return this.db
        .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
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

  async setSchedule(id: ObjectId, schedule: BenchmarkSchedule | null): Promise<BenchmarkDocument | null> {
    return this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOneAndUpdate(
      { _id: id, organizationId: this.orgId, kind: "definition" },
      schedule
        ? { $set: { schedule, updatedAt: new Date() } }
        : { $unset: { schedule: "" }, $set: { updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  }

  async setGovernance(
    id: ObjectId,
    patch: { baseline?: BenchmarkBaseline; dataPolicy?: BenchmarkDataPolicy },
  ): Promise<BenchmarkDocument | null> {
    return this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOneAndUpdate(
      { _id: id, organizationId: this.orgId, kind: "definition" },
      { $set: { ...patch, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  }

  async saveGovernanceDecision(
    id: ObjectId,
    decision: BenchmarkGovernanceDecision,
  ): Promise<void> {
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { governanceDecision: decision, updatedAt: new Date() } },
    );
  }

  async findRunByIdempotencyKey(
    definitionId: ObjectId,
    key: string,
  ): Promise<BenchmarkDocument | null> {
    return this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOne({
      organizationId: this.orgId,
      definitionId,
      idempotencyKey: key,
    });
  }

  async setModelSnapshots(
    id: ObjectId,
    modelSnapshots: NonNullable<BenchmarkDocument["modelSnapshots"]>,
  ): Promise<void> {
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { modelSnapshots, updatedAt: new Date() } },
    );
  }

  async setPromptSnapshot(
    id: ObjectId,
    promptSnapshot: NonNullable<BenchmarkDocument["promptSnapshot"]>,
  ): Promise<void> {
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { promptSnapshot, updatedAt: new Date() } },
    );
  }

  async setJudgeSnapshot(
    id: ObjectId,
    judgeSnapshot: NonNullable<BenchmarkDocument["judgeSnapshot"]>,
  ): Promise<void> {
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      { $set: { judgeSnapshot, updatedAt: new Date() } },
    );
  }

  async setRunBilling(
    id: ObjectId,
    billingRoutes: NonNullable<BenchmarkDocument["billingRoutes"]>,
    spendActorId: ObjectId,
    modelSnapshots?: BenchmarkDocument["modelSnapshots"],
  ): Promise<void> {
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).updateOne(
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
    status: BenchmarkStatus,
    extra?: Partial<
      Pick<
        BenchmarkDocument,
        | "startedAt"
        | "completedAt"
        | "progress"
        | "errorMessage"
        | "failureCode"
        | "failureDetail"
        | "failureSource"
      >
    >,
  ): Promise<BenchmarkDocument | null> {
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
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async saveSummary(
    id: ObjectId,
    summary: BenchmarkSummary,
  ): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: { summary, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
  }

  async saveRecommendations(
    id: ObjectId,
    recommendations: BenchmarkDocument["recommendations"],
  ): Promise<void> {
    await this.db
      .collection(BENCHMARKS_COLLECTION)
      .updateOne(
        { _id: id, organizationId: this.orgId },
        { $set: { recommendations, updatedAt: new Date() } },
      );
  }

  async selectRecommendation(
    id: ObjectId,
    tier: NonNullable<BenchmarkDocument["recommendations"]>["selectedTier"],
    selectedBy: ObjectId,
    selectionReason?: string,
    overrideReason?: string,
  ): Promise<BenchmarkDocument | null> {
    const setFields: Record<string, unknown> = {
      "recommendations.selectedTier": tier,
      "recommendations.selectedBy": selectedBy,
      "recommendations.selectedAt": new Date(),
      updatedAt: new Date(),
    };

    if (selectionReason) setFields["recommendations.selectionReason"] = selectionReason;
    if (overrideReason) setFields["recommendations.overrideReason"] = overrideReason;

    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  /** Replaces a pick's projected cost with one worked out from the plan as it is now. */
  async setRecommendationProjection(
    id: ObjectId,
    modelId: string,
    projection: Partial<Recommendation>,
  ): Promise<void> {
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).updateOne(
      { _id: id, organizationId: this.orgId },
      {
        $set: Object.fromEntries(
          Object.entries(projection).map(([key, value]) => [`recommendations.recommendations.$[pick].${key}`, value]),
        ),
      },
      { arrayFilters: [{ "pick.modelId": modelId }] },
    );
  }

  // ── Sharing ─────────────────────────────────────────────────────

  async addSharedWith(
    benchmarkId: ObjectId,
    entries: SharedWith[],
  ): Promise<BenchmarkDocument | null> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOneAndUpdate(
        { _id: benchmarkId, organizationId: this.orgId },
        {
          $addToSet: { sharedWith: { $each: entries } },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after" },
      );
  }

  async getSharedWith(benchmarkId: ObjectId): Promise<SharedWith[]> {
    const doc = await this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOne(
        { _id: benchmarkId, organizationId: this.orgId },
        { projection: { sharedWith: 1 } },
      );

    return doc?.sharedWith ?? [];
  }

  async findSharedWithUser(userId: ObjectId): Promise<BenchmarkDocument[]> {
    return this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .find({
        organizationId: this.orgId,
        "sharedWith.userId": userId,
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  // ── Result documents ──────────────────────────────────────────────

  async saveResults(
    results: Omit<BenchmarkResultDocument, "_id">[],
  ): Promise<number> {
    if (results.length === 0) return 0;

    const res = await this.db
      .collection<BenchmarkResultDocument>(BENCHMARK_RESULTS_COLLECTION)
      .bulkWrite(
        results.map((result) => {
          const { createdAt, ...fields } = result;
          return {
            updateOne: {
              filter: {
                organizationId: this.orgId,
                benchmarkId: result.benchmarkId,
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
    events: BenchmarkTraceEvent[],
  ): Promise<number> {
    if (events.length === 0) return 0;
    const now = new Date();
    const traces = events.map((event) => toTraceDocument(this.orgId, id, event, now));
    const artifacts = traces.flatMap((trace) => toArtifactDocuments(trace, now));
    const traceResult = await this.db
      .collection<BenchmarkTraceDocument>(BENCHMARK_TRACES_COLLECTION)
      .bulkWrite(
        traces.map((trace) => ({
          updateOne: {
            filter: {
              organizationId: this.orgId,
              benchmarkId: id,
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
        .collection<BenchmarkArtifactDocument>(BENCHMARK_ARTIFACTS_COLLECTION)
        .bulkWrite(
          artifacts.map((artifact) => ({
            updateOne: {
              filter: {
                organizationId: this.orgId,
                benchmarkId: id,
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

  async hasResults(benchmarkId: ObjectId): Promise<boolean> {
    const count = await this.db
      .collection(BENCHMARK_RESULTS_COLLECTION)
      .countDocuments({ benchmarkId, organizationId: this.orgId }, { limit: 1 });
    return count > 0;
  }

  async getResults(
    benchmarkId: ObjectId,
    skip = 0,
    limit = 100,
    filters: BenchmarkResultFilters = {},
  ): Promise<{ results: BenchmarkResultDocument[]; total: number }> {
    const col =
      this.db.collection<BenchmarkResultDocument>(
        BENCHMARK_RESULTS_COLLECTION,
      );

    const query: Filter<BenchmarkResultDocument> = {
      organizationId: this.orgId,
      benchmarkId,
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
    benchmarkId: ObjectId,
    skip = 0,
    limit = 100,
    filters: BenchmarkTraceFilters = {},
  ): Promise<{ traces: BenchmarkTraceDocument[]; total: number }> {
    const col = this.db.collection<BenchmarkTraceDocument>(BENCHMARK_TRACES_COLLECTION);
    const query: Filter<BenchmarkTraceDocument> = {
      organizationId: this.orgId,
      benchmarkId,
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

  async deleteResultsByBenchmark(benchmarkId: ObjectId): Promise<number> {
    const result = await this.db
      .collection(BENCHMARK_RESULTS_COLLECTION)
      .deleteMany({ benchmarkId, organizationId: this.orgId });

    return result.deletedCount;
  }

  // ── Aggregates ────────────────────────────────────────────────────

  async countThisMonth(): Promise<number> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    return this.db
      .collection(BENCHMARKS_COLLECTION)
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
  benchmarkId: ObjectId,
  event: BenchmarkTraceEvent,
  createdAt: Date,
): Omit<BenchmarkTraceDocument, "_id"> {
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
    benchmarkId,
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
  trace: Omit<BenchmarkTraceDocument, "_id">,
  createdAt: Date,
): Omit<BenchmarkArtifactDocument, "_id">[] {
  const raw = trace.payload?.artifacts ?? trace.payload?.artifact;
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return values.flatMap((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const artifact = value as Record<string, unknown>;
    const type = stringValue(artifact.type) ?? "artifact";
    return [{
      organizationId: trace.organizationId,
      benchmarkId: trace.benchmarkId,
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
