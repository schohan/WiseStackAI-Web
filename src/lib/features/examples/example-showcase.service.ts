import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../modules/audit/audit.repository";
import { createAuditEntry } from "../../modules/audit/audit.helper";
import {
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_SETTINGS,
  ORGANIZATIONS_COLLECTION,
} from "../../modules/organization/organization.schema";
import { PresetRepository } from "../../modules/presets/preset.repository";
import { BillingRepository } from "../billing/workflows/accounts/billing.repository";
import { BillingService } from "../billing/workflows/accounts/billing.service";
import { estimateModelMatcherCredits } from "../billing/workflows/accounts/credit-costs";
import { EvaluationBackendClient } from "../../modules/evaluation-backend-client/evaluation-backend.client";
import { EvaluationRepository } from "../evaluations/workflows/runs/evaluation.repository";
import { EvaluationService } from "../evaluations/workflows/runs/evaluation.service";
import {
  EVALUATIONS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
  type EvaluationDocument,
  type EvaluationResultDocument,
  type EvaluationSummary,
} from "../evaluations/workflows/runs/evaluation.schema";
import { assignModelRanks } from "../evaluations/workflows/runs/model-ranking";
import { TICKET_ROUTING_SCENARIO_ID } from "../evaluations/workflows/runs/ticket-routing";
import { isEvaluationsEnabled } from "../evaluations/workflows/runs/evaluation-access";
import { GoldenDatasetService } from "../golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetNameConflictError,
  EXAMPLE_SLICE_SAMPLE_IDS,
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  type GoldenDatasetDocument,
  type GoldenDatasetSample,
} from "../golden-datasets/workflows/datasets/golden-dataset.schema";
import { ModelMatcherBackendClient } from "../../modules/model-matcher-backend-client/model-matcher-backend.client";
import { ModelMatcherService } from "../model-matcher/workflows/matcher/model-matcher.service";
import {
  MODEL_MATCHERS_COLLECTION,
  type ModelMatcherOutput,
  type ModelMatcherSnapshotModel,
} from "../model-matcher/workflows/matcher/model-matcher.schema";
import { InferenceRegistryService } from "../model-registry/workflows/catalog/inference-registry.service";
import { STAGED_MODELS_COLLECTION } from "../model-registry/workflows/catalog/model-registry.schema";
import { ModelScoringService } from "../model-scoring/workflows/scoring/model-scoring.service";
import {
  EXAMPLE_JOBS,
  EXAMPLE_MODEL_COUNT,
  exampleJob,
  matchPromptForJob,
  pickCandidates,
  pickJudge,
  rowsForJob,
  type ExampleJob,
  type ExampleKind,
} from "./example-catalog";
import { exampleMockScenario } from "./example-live";
import { ExampleShowcaseRepository } from "./example-showcase.repository";
import {
  PLATFORM_EXAMPLE_CREDIT_FLOOR,
  PLATFORM_EXAMPLE_CREDIT_GRANT,
  PLATFORM_EXAMPLES_ORG_KIND,
  PLATFORM_EXAMPLES_ORG_SLUG,
  ExampleInFlightError,
  ExampleMockModeError,
  ExampleModelMissingError,
  ExampleNotReadyError,
  type ExampleSetup,
  type ExampleShowcaseDocument,
  type ShowcaseStatus,
} from "./example-showcase.schema";

export interface ExampleActor {
  actorId: ObjectId;
  headers: Headers;
}

export interface ExampleCard {
  key: string;
  kind: ExampleKind;
  scenarioId: string;
  title: string;
  description: string;
  status: ShowcaseStatus | "missing";
  /** True when the cached run used the mock execution plane. */
  sample?: boolean;
  error?: string;
  setup?: {
    categoryId: string;
    prompt?: string;
    context?: string;
    metrics?: string[];
    inferenceIds: string[];
    modelIds?: string[];
    modelNames: string[];
    judgeModelId?: string;
    rowCount: number;
    runner?: "mock" | "live";
  };
  snapshot?: Record<string, unknown>;
}

export type ExampleRunResult =
  | { confirmRequired: true; credits: number; modelCount: number; rowCount: number }
  | { confirmRequired: false; credits: number; evaluationId?: string; matchId?: string }
  | {
      copied: true;
      evaluationId?: string;
      matchId?: string;
      prompt?: string;
      context?: string;
      categoryId?: string;
      inferenceIds?: string[];
    };

interface PlatformHome {
  orgId: ObjectId;
  teamId: ObjectId;
  workspaceId: ObjectId;
}

const ACTIVE: ShowcaseStatus[] = ["queued", "running"];

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "Example run failed";
}

function recordOf(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function runnerOf(value: unknown): "mock" | "live" | undefined {
  return value === "mock" || value === "live" ? value : undefined;
}

function snapshotModels(value: unknown): ModelMatcherSnapshotModel[] {
  if (!Array.isArray(value)) return [];
  const models: ModelMatcherSnapshotModel[] = [];
  for (const item of value) {
    const row = recordOf(item);
    const inferenceId = typeof row?.inferenceId === "string" ? row.inferenceId : "";
    if (!inferenceId) continue;
    models.push({
      inferenceId,
      displayName: typeof row?.displayName === "string" ? row.displayName : inferenceId,
      providerSlug: typeof row?.providerSlug === "string" ? row.providerSlug : "",
      rank: typeof row?.rank === "number" ? row.rank : models.length + 1,
      finalScore: typeof row?.finalScore === "number" ? row.finalScore : 0,
    });
  }
  return models;
}

function snapshotOutputs(value: unknown): ModelMatcherOutput[] {
  if (!Array.isArray(value)) return [];
  const outputs: ModelMatcherOutput[] = [];
  for (const item of value) {
    const row = recordOf(item);
    const inferenceId = typeof row?.inferenceId === "string" ? row.inferenceId : "";
    if (!inferenceId) continue;
    const output: ModelMatcherOutput = { inferenceId };
    if (typeof row?.text === "string") output.text = row.text;
    if (typeof row?.error === "string") output.error = row.error;
    if (typeof row?.latencyMs === "number") output.latencyMs = row.latencyMs;
    if (typeof row?.tokenCount === "number") output.tokenCount = row.tokenCount;
    if (Array.isArray(row?.assets)) {
      const assets = row.assets.flatMap<NonNullable<ModelMatcherOutput["assets"]>[number]>((asset) => {
        const record = recordOf(asset);
        const kind = record?.kind;
        const url = record?.url;
        if ((kind !== "image" && kind !== "audio" && kind !== "video") || typeof url !== "string") {
          return [];
        }
        return [
          {
            kind,
            url,
            ...(typeof record?.mimeType === "string" ? { mimeType: record.mimeType } : {}),
            ...(typeof record?.alt === "string" ? { alt: record.alt } : {}),
            ...(typeof record?.posterUrl === "string" ? { posterUrl: record.posterUrl } : {}),
          },
        ];
      });
      if (assets.length > 0) output.assets = assets;
    }
    outputs.push(output);
  }
  return outputs;
}

function cannedEvalResults(snapshot: Record<string, unknown> | undefined): Array<{
  sampleIndex: number;
  modelId: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  scores: Record<string, number>;
}> {
  const rows = snapshot?.results;
  if (!Array.isArray(rows)) return [];
  const parsed = [];
  for (const item of rows) {
    const row = recordOf(item);
    const modelId = typeof row?.modelId === "string" ? row.modelId : "";
    if (!ObjectId.isValid(modelId)) continue;
    const scores: Record<string, number> = {};
    const rawScores = recordOf(row?.scores);
    if (rawScores) {
      for (const [key, value] of Object.entries(rawScores)) {
        if (typeof value === "number") scores[key] = value;
      }
    }
    parsed.push({
      sampleIndex: typeof row?.sampleIndex === "number" ? row.sampleIndex : parsed.length,
      modelId,
      input: typeof row?.input === "string" ? row.input : "",
      expectedOutput: typeof row?.expectedOutput === "string" ? row.expectedOutput : "",
      actualOutput: typeof row?.actualOutput === "string" ? row.actualOutput : "",
      scores,
    });
  }
  return parsed;
}

function cannedSummary(
  results: Omit<EvaluationResultDocument, "_id">[],
  metrics: string[],
  judgeModelId?: string,
): EvaluationSummary {
  const byModel = new Map<
    string,
    {
      totals: Record<string, number>;
      counts: Record<string, number>;
      cost: number;
      latency: number;
      rows: number;
    }
  >();
  for (const result of results) {
    const id = result.modelId.toString();
    const entry = byModel.get(id) ?? {
      totals: {},
      counts: {},
      cost: 0,
      latency: 0,
      rows: 0,
    };
    entry.rows += 1;
    entry.cost += result.metadata.cost;
    entry.latency += result.metadata.latencyMs;
    for (const [metric, score] of Object.entries(result.scores)) {
      entry.totals[metric] = (entry.totals[metric] ?? 0) + score;
      entry.counts[metric] = (entry.counts[metric] ?? 0) + 1;
    }
    byModel.set(id, entry);
  }
  const rankedInput = [...byModel.entries()].map(([modelId, entry]) => {
    const scores: Record<string, number> = {};
    const names = metrics.length > 0 ? metrics : Object.keys(entry.totals);
    for (const metric of names) {
      const count = entry.counts[metric] ?? 0;
      if (count > 0) {
        scores[metric] = parseFloat(((entry.totals[metric] ?? 0) / count).toFixed(4));
      }
    }
    return {
      modelId,
      scores,
      cost: entry.rows ? entry.cost / entry.rows : 0,
      latencyMs: entry.rows ? entry.latency / entry.rows : 0,
    };
  });
  const ranks = new Map(
    assignModelRanks(rankedInput, judgeModelId).map((row) => [row.modelId, row]),
  );
  return {
    modelResults: rankedInput
      .map((row) => {
        const assigned = ranks.get(row.modelId);
        return {
          modelId: new ObjectId(row.modelId),
          scores: row.scores,
          rank: assigned?.rank ?? 0,
          ...(assigned?.selfJudged ? { selfJudged: true as const } : {}),
        };
      })
      .sort((left, right) => left.rank - right.rank),
  };
}

function cardOf(doc: ExampleShowcaseDocument, includeSnapshot: boolean): ExampleCard {
  return {
    key: doc.key,
    kind: doc.kind,
    scenarioId: doc.scenarioId,
    title: doc.title,
    description: doc.description,
    status: doc.status,
    ...(doc.setup?.runner === "mock" ? { sample: true } : {}),
    ...(doc.error ? { error: doc.error } : {}),
    ...(doc.setup
      ? {
          setup: {
            categoryId: doc.setup.categoryId,
            ...(doc.setup.prompt ? { prompt: doc.setup.prompt } : {}),
            ...(doc.setup.context ? { context: doc.setup.context } : {}),
            ...(doc.setup.metrics ? { metrics: doc.setup.metrics } : {}),
            inferenceIds: doc.setup.inferenceIds,
            ...(includeSnapshot ? { modelIds: doc.setup.modelIds } : {}),
            modelNames: doc.setup.modelNames,
            ...(doc.setup.judgeModelId ? { judgeModelId: doc.setup.judgeModelId } : {}),
            rowCount: doc.setup.rowCount,
            ...(doc.setup.runner ? { runner: doc.setup.runner } : {}),
          },
        }
      : {}),
    ...(includeSnapshot && doc.snapshot ? { snapshot: doc.snapshot } : {}),
  };
}

export class ExampleShowcaseService {
  private repo: ExampleShowcaseRepository;
  private audit: AuditLogRepository;

  constructor(
    private db: Db,
    private deps?: {
      evaluationBackend?: EvaluationBackendClient;
      matcherBackend?: ModelMatcherBackendClient;
    },
  ) {
    this.repo = new ExampleShowcaseRepository(db);
    this.audit = new AuditLogRepository(db);
  }

  async list(): Promise<ExampleCard[]> {
    const docs = await this.syncAll();
    const byKey = new Map(docs.map((doc) => [doc.key, doc]));
    return EXAMPLE_JOBS.map((job) => {
      const doc = byKey.get(job.key);
      if (!doc) {
        return {
          key: job.key,
          kind: job.kind,
          scenarioId: job.scenarioId,
          title: job.title,
          description: job.description,
          status: "missing" as const,
        };
      }
      return { ...cardOf(doc, false), title: job.title, description: job.description };
    });
  }

  async get(kind: string, scenarioId: string): Promise<ExampleCard> {
    const spec = exampleJob(kind, scenarioId);
    if (!spec) throw new ExampleNotReadyError();
    const doc = await this.syncKey(spec.key);
    if (!doc || doc.status !== "completed" || !doc.snapshot) {
      if (spec.kind !== "evaluation" || spec.scenarioId !== TICKET_ROUTING_SCENARIO_ID) {
        throw new ExampleNotReadyError();
      }
      return {
        key: spec.key, kind: spec.kind, scenarioId, title: spec.title,
        description: spec.description, status: doc?.status ?? "missing",
      };
    }
    return { ...cardOf(doc, true), title: spec.title, description: spec.description };
  }

  async generate(actor: ExampleActor): Promise<ExampleCard[]> {
    await this.repo.ensureIndexes();
    const home = await this.ensurePlatform(actor);
    const existing = await this.repo.list();
    for (const spec of EXAMPLE_JOBS) {
      const current = existing.find((doc) => doc.key === spec.key);
      if (current && (ACTIVE.includes(current.status) || current.status === "completed")) {
        continue;
      }
      if (current) await this.repo.deleteByKey(spec.key);
      await this.startPlatformJob(home, spec, actor);
    }
    await this.audit.log(
      createAuditEntry({
        organizationId: home.orgId,
        actor: { userId: actor.actorId, type: "user" },
        action: "example.generate",
        resourceType: "exampleShowcase",
        resourceId: home.orgId,
        after: { jobs: EXAMPLE_JOBS.map((job) => job.key) },
        headers: actor.headers,
      }),
    );
    return this.list();
  }

  async clear(actor: ExampleActor): Promise<void> {
    const docs = await this.syncAll();
    if (docs.some((doc) => ACTIVE.includes(doc.status))) {
      throw new ExampleInFlightError();
    }
    const org = await this.platformOrg();
    await this.repo.deleteAll();
    if (org) await this.deletePlatformRuns(org._id);
    await this.audit.log(
      createAuditEntry({
        organizationId: org?._id ?? null,
        actor: { userId: actor.actorId, type: "user" },
        action: "example.clear",
        resourceType: "exampleShowcase",
        resourceId: org?._id ?? null,
        after: { cleared: docs.length },
        headers: actor.headers,
      }),
    );
  }

  async startWorkspaceRun(input: {
    orgId: ObjectId;
    workspaceId: ObjectId;
    teamId: string;
    kind: string;
    scenarioId: string;
    confirm: boolean;
    /** Keep a saved copy of the example results. */
    copy?: boolean;
    /** Prepare an editable setup for customer input. */
    adapt?: boolean;
    actor: ExampleActor;
  }): Promise<ExampleRunResult> {
    const spec = exampleJob(input.kind, input.scenarioId);
    if (!spec) throw new ExampleNotReadyError();
    const doc = await this.syncKey(spec.key);
    if (input.adapt) {
      const setup = doc?.status === "completed" ? doc.setup : undefined;
      const isRouting = spec.scenarioId === TICKET_ROUTING_SCENARIO_ID;
      if (!setup && !isRouting) throw new ExampleNotReadyError();
      if (spec.kind === "model-match") {
        const prompt = isRouting ? matchPromptForJob(spec, (await rowsForJob(spec))[0]) : setup;
        if (!prompt?.prompt) throw new ExampleNotReadyError();
        return {
          copied: true, prompt: prompt.prompt, context: prompt.context,
          categoryId: spec.categoryId, inferenceIds: setup?.inferenceIds ?? [],
        };
      }
      if (!(await isEvaluationsEnabled(this.db, input.orgId))) throw new ExampleNotReadyError();
      const evaluations = new EvaluationService(this.db, input.orgId, {
        backendClient: this.deps?.evaluationBackend,
      });
      const modelIds = await this.availableStagedModels(setup?.modelIds ?? []);
      const draft = await evaluations.createEvaluation({
        draft: true, teamId: input.teamId, presetId: input.workspaceId.toString(),
        name: spec.title, description: spec.description, scenarioId: spec.scenarioId,
        modelIds, shortlistedModelIds: modelIds,
      }, input.actor);
      await this.audit.log(createAuditEntry({
        organizationId: input.orgId,
        actor: { userId: input.actor.actorId, type: "user" },
        action: "example.adapt",
        resourceType: "evaluation",
        resourceId: draft._id,
        after: { scenarioId: spec.scenarioId },
        headers: input.actor.headers,
      }));
      return { copied: true, evaluationId: draft._id.toString() };
    }
    if (!doc || doc.status !== "completed" || !doc.setup) throw new ExampleNotReadyError();
    if (input.copy) return this.copyExample(input, spec, doc);
    const runSetup = spec.kind === "evaluation" && spec.scenarioId === TICKET_ROUTING_SCENARIO_ID
      ? { ...doc.setup, metrics: spec.metrics }
      : doc.setup;
    const credits = this.quote(spec, runSetup);
    if (!input.confirm) {
      return {
        confirmRequired: true,
        credits,
        modelCount: spec.kind === "evaluation" ? doc.setup.modelIds.length : doc.setup.inferenceIds.length,
        rowCount: doc.setup.rowCount,
      };
    }
    if (spec.kind === "evaluation") {
      if (!(await isEvaluationsEnabled(this.db, input.orgId))) {
        throw new ExampleNotReadyError();
      }
      await this.assertStagedModels(doc.setup.modelIds);
      const rows = await rowsForJob(spec);
      const datasets = new GoldenDatasetService(this.db, input.orgId);
      const dataset = await datasets.ensureExampleSlice(
        {
          sampleId: spec.sliceSampleId!,
          teamId: input.teamId,
          name: `${spec.title} — example`,
          description: spec.description,
          rows,
        },
        input.actor,
      );
      const created = await this.createEvaluationRun({
        orgId: input.orgId,
        teamId: input.teamId,
        workspaceId: input.workspaceId.toString(),
        name: spec.title,
        description: spec.description,
        scenarioId: spec.scenarioId,
        datasetId: dataset._id.toString(),
        datasetVersion: dataset.currentVersion || 1,
        modelIds: doc.setup.modelIds,
        metrics: runSetup.metrics ?? [],
        judgeModelId: doc.setup.judgeModelId,
        actor: input.actor,
      });
      return { confirmRequired: false, credits, evaluationId: created.definitionId };
    }

    await this.assertInferenceModels(spec.categoryId, doc.setup.inferenceIds);
    const matcher = new ModelMatcherService(this.db, input.orgId, {
      backendClient: this.deps?.matcherBackend,
    });
    const created = await matcher.createAndRun(
      {
        presetId: input.workspaceId.toString(),
        teamId: input.teamId,
        categoryId: spec.categoryId,
        prompt: doc.setup.prompt ?? "",
        ...(doc.setup.context ? { context: doc.setup.context } : {}),
        inferenceIds: doc.setup.inferenceIds,
        ...this.mockRunOption(),
      },
      input.actor,
    );
    return { confirmRequired: false, credits, matchId: created._id.toString() };
  }

  private async copyExample(
    input: {
      orgId: ObjectId;
      workspaceId: ObjectId;
      teamId: string;
      actor: ExampleActor;
    },
    spec: ExampleJob,
    doc: ExampleShowcaseDocument,
  ): Promise<ExampleRunResult> {
    const setup = doc.setup;
    if (!setup) throw new ExampleNotReadyError();
    if (spec.kind === "model-match") {
      const prompt = setup.prompt?.trim() ?? "";
      if (!prompt) throw new ExampleNotReadyError();
      const models = snapshotModels(doc.snapshot?.models);
      const allowed = new Set(
        (models.length > 0 ? models : setup.inferenceIds.map((inferenceId) => ({ inferenceId }))).map(
          (model) => model.inferenceId,
        ),
      );
      const matcher = new ModelMatcherService(this.db, input.orgId, {
        backendClient: this.deps?.matcherBackend,
      });
      const created = await matcher.recordExampleCopy(
        {
          presetId: input.workspaceId.toString(),
          teamId: input.teamId,
          categoryId: spec.categoryId,
          prompt,
          ...(setup.context ? { context: setup.context } : {}),
          models,
          outputs: snapshotOutputs(doc.snapshot?.outputs).filter((output) =>
            allowed.has(output.inferenceId),
          ),
          inferenceIds: setup.inferenceIds,
          runner: setup.runner ?? runnerOf(doc.snapshot?.runner),
        },
        input.actor,
      );
      return { copied: true, matchId: created._id.toString() };
    }
    if (!(await isEvaluationsEnabled(this.db, input.orgId))) {
      throw new ExampleNotReadyError();
    }
    await this.assertStagedModels(setup.modelIds);
    const rows = await rowsForJob(spec);
    if (rows.length === 0) throw new ExampleNotReadyError();
    const dataset = await this.createOwnedExampleDataset(
      input.orgId,
      {
        teamId: input.teamId,
        title: spec.title,
        description: spec.description,
        rows,
      },
      input.actor,
    );
    const created = await this.createEvaluationRun({
      orgId: input.orgId,
      teamId: input.teamId,
      workspaceId: input.workspaceId.toString(),
      name: spec.title,
      description: spec.description,
      scenarioId: spec.scenarioId,
      datasetId: dataset._id.toString(),
      datasetVersion: dataset.currentVersion || 1,
      modelIds: setup.modelIds,
      metrics: setup.metrics ?? [],
      judgeModelId: setup.judgeModelId,
      actor: input.actor,
      startRun: false,
    });
    await this.attachCannedEvaluation(
      input.orgId,
      created.definitionId,
      setup,
      doc.snapshot,
      input.actor,
    );
    return { copied: true, evaluationId: created.definitionId };
  }

  /** A dataset that belongs only to this copy. Editing it does not change the example. */
  private async createOwnedExampleDataset(
    orgId: ObjectId,
    input: {
      teamId: string;
      title: string;
      description: string;
      rows: GoldenDatasetSample[];
    },
    actor: ExampleActor,
  ): Promise<GoldenDatasetDocument> {
    const datasets = new GoldenDatasetService(this.db, orgId);
    const base = `${input.title} example`;
    for (let n = 1; n <= 20; n += 1) {
      const name = n === 1 ? base : `${base} ${n}`;
      try {
        return await datasets.createDataset(
          {
            scope: "team",
            teamId: input.teamId,
            name,
            description: input.description,
            format: "json",
          },
          input.rows,
          actor,
        );
      } catch (err) {
        if (err instanceof DatasetNameConflictError) continue;
        throw err;
      }
    }
    throw new DatasetNameConflictError(base);
  }

  /** Store the example's saved scores on a new run. Does not dispatch or bill. */
  private async attachCannedEvaluation(
    orgId: ObjectId,
    definitionId: string,
    setup: ExampleSetup,
    snapshot: Record<string, unknown> | undefined,
    actor: ExampleActor,
  ): Promise<void> {
    const canned = cannedEvalResults(snapshot);
    if (canned.length === 0 || !ObjectId.isValid(definitionId)) return;
    const repo = new EvaluationRepository(this.db, orgId);
    const definition = await repo.findById(new ObjectId(definitionId));
    if (!definition) return;
    const run = await repo.createRunFromDefinition(
      definition,
      { trigger: "example_copy" },
      actor.actorId,
    );
    const now = new Date();
    const results: Omit<EvaluationResultDocument, "_id">[] = canned.map((row) => ({
      evaluationId: run._id,
      organizationId: orgId,
      modelId: new ObjectId(row.modelId),
      caseId: `example-${row.sampleIndex}`,
      caseKind: "legacy",
      tags: [],
      caseMetadata: {},
      sampleIndex: row.sampleIndex,
      runIndex: 0,
      attempt: 1,
      attemptState: "succeeded",
      evaluatorEvidence: { scores: row.scores },
      input: row.input,
      expectedOutput: row.expectedOutput,
      actualOutput: row.actualOutput,
      scores: row.scores,
      metadata: { latencyMs: 0, tokenCount: 0, cost: 0 },
      createdAt: now,
      updatedAt: now,
    }));
    await repo.saveResults(results);
    await repo.saveSummary(
      run._id,
      cannedSummary(results, setup.metrics ?? [], setup.judgeModelId),
    );
    const runner = setup.runner === "mock" ? "mock" : "live";
    if (setup.modelIds.length > 0) {
      await repo.setModelSnapshots(
        run._id,
        setup.modelIds.map((modelId, index) => ({
          modelId,
          requestedInferenceId: setup.inferenceIds[index] ?? null,
          displayName: setup.modelNames[index] ?? null,
          providerSlug: null,
          runner,
        })),
      );
    }
    await repo.updateStatus(run._id, "completed", {
      startedAt: now,
      completedAt: now,
      progress: { completed: results.length, total: results.length },
    });
  }

  private quote(spec: ExampleJob, setup: ExampleSetup): number {
    if (spec.kind === "evaluation") {
      return EvaluationService.estimateCreditCost(setup.modelIds.length, setup.rowCount, {
        metrics: setup.metrics,
        runsPerSample: 1,
      });
    }
    return estimateModelMatcherCredits(setup.inferenceIds.length);
  }

  private async assertStagedModels(modelIds: string[]): Promise<void> {
    if (modelIds.length === 0) {
      throw new ExampleModelMissingError("This example has no models.");
    }
    if ((await this.availableStagedModels(modelIds)).length !== modelIds.length) {
      throw new ExampleModelMissingError(
        "A model from this example is no longer in the registry.",
      );
    }
  }

  private async availableStagedModels(modelIds: string[]): Promise<string[]> {
    if (!modelIds.length) return [];
    const ids = modelIds.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
    const models = await this.db.collection(STAGED_MODELS_COLLECTION).find({
      _id: { $in: ids }, status: "active",
    }, { projection: { _id: 1 } }).toArray();
    const active = new Set(models.map((model) => model._id.toString()));
    return modelIds.filter((id) => active.has(id));
  }

  private async assertInferenceModels(categoryId: string, inferenceIds: string[]): Promise<void> {
    try {
      await new ModelScoringService(this.db).resolveSelectedModels({
        categoryId,
        inferenceIds,
        maxModels: Math.max(inferenceIds.length, 1),
      });
    } catch (err) {
      throw new ExampleModelMissingError(messageOf(err));
    }
  }

  private async syncAll(): Promise<ExampleShowcaseDocument[]> {
    const docs = await this.repo.list();
    const synced: ExampleShowcaseDocument[] = [];
    for (const doc of docs) synced.push(await this.syncDoc(doc));
    return synced;
  }

  private async syncKey(key: string): Promise<ExampleShowcaseDocument | null> {
    const doc = await this.repo.findByKey(key);
    if (!doc) return null;
    return this.syncDoc(doc);
  }

  private async syncDoc(doc: ExampleShowcaseDocument): Promise<ExampleShowcaseDocument> {
    if (!doc.sourceRunId || !ObjectId.isValid(doc.sourceRunId)) return doc;
    if (doc.status === "completed" && doc.snapshot) return doc;
    if (doc.status === "failed") return doc;
    try {
      if (doc.kind === "evaluation") {
        const service = new EvaluationService(this.db, doc.organizationId, {
          backendClient: this.deps?.evaluationBackend,
        });
        const evaluation = await service.syncFromBackend(new ObjectId(doc.sourceRunId));
        if (!evaluation) return doc;
        return this.applyRunStatus(doc, evaluation.status, evaluation.errorMessage, async () =>
          this.evaluationSnapshot(doc, evaluation),
        );
      }
      const matcher = new ModelMatcherService(this.db, doc.organizationId, {
        backendClient: this.deps?.matcherBackend,
        viewerIsSuperadmin: true,
      });
      const trial = await matcher.syncFromBackend(new ObjectId(doc.sourceRunId));
      return this.applyRunStatus(doc, trial.status, trial.errorMessage, async () => ({
        prompt: trial.prompt,
        ...(trial.context ? { context: trial.context } : {}),
        categoryId: trial.categoryId,
        models: trial.models,
        outputs: trial.outputs,
        ...(trial.runner ? { runner: trial.runner } : {}),
      }));
    } catch (err) {
      return (await this.repo.update(doc.key, { error: messageOf(err) })) ?? doc;
    }
  }

  private async applyRunStatus(
    doc: ExampleShowcaseDocument,
    status: string,
    error: string | undefined,
    snapshot: () => Promise<Record<string, unknown>>,
  ): Promise<ExampleShowcaseDocument> {
    if (status === "queued" || status === "running") {
      return (await this.repo.update(doc.key, { status })) ?? doc;
    }
    if (status === "completed") {
      const body = await snapshot();
      return (
        (await this.repo.update(doc.key, {
          status: "completed",
          snapshot: body,
          completedAt: new Date(),
          error: undefined,
        })) ?? doc
      );
    }
    return (
      (await this.repo.update(doc.key, {
        status: "failed",
        error: error || "Example run failed",
      })) ?? doc
    );
  }

  private async evaluationSnapshot(
    doc: ExampleShowcaseDocument,
    evaluation: EvaluationDocument,
  ): Promise<Record<string, unknown>> {
    const listed = await new EvaluationRepository(this.db, doc.organizationId).getResults(
      evaluation._id,
      0,
      100,
    );
    return {
      ...(doc.setup?.judgeModelId ? { judgeModelId: doc.setup.judgeModelId } : {}),
      ...(evaluation.modelSnapshots?.[0]?.runner
        ? { runner: evaluation.modelSnapshots[0].runner }
        : {}),
      metrics: doc.setup?.metrics ?? [],
      modelNames: doc.setup?.modelNames ?? [],
      summary: evaluation.summary ?? null,
      results: listed.results.map((row) => ({
        sampleIndex: row.sampleIndex,
        modelId: row.modelId.toString(),
        modelName: evaluation.modelSnapshots?.find((model) => model.modelId === row.modelId.toString())?.displayName,
        input: row.input,
        expectedOutput: row.expectedOutput,
        actualOutput: row.actualOutput,
        scores: row.scores,
      })),
    };
  }

  private async startPlatformJob(
    home: PlatformHome,
    spec: ExampleJob,
    actor: ExampleActor,
  ): Promise<void> {
    const base = {
      key: spec.key,
      kind: spec.kind,
      scenarioId: spec.scenarioId,
      title: spec.title,
      description: spec.description,
      organizationId: home.orgId,
      createdBy: actor.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    try {
      const started =
        spec.kind === "evaluation"
          ? await this.enqueueEvaluation(home, spec, actor)
          : await this.enqueueMatch(home, spec, actor);
      await this.repo.insert({
        ...base,
        status: "queued",
        setup: started.setup,
        sourceRunId: started.sourceRunId,
      });
    } catch (err) {
      await this.repo.insert({
        ...base,
        status: "failed",
        error: messageOf(err),
      });
    }
  }

  private async enqueueEvaluation(
    home: PlatformHome,
    spec: ExampleJob,
    actor: ExampleActor,
  ): Promise<{ sourceRunId: string; setup: ExampleSetup }> {
    const ranked = await this.ranked(spec.categoryId, spec.needsJudge ? 8 : EXAMPLE_MODEL_COUNT);
    const candidates = pickCandidates(ranked, EXAMPLE_MODEL_COUNT);
    if (candidates.length === 0) {
      throw new ExampleModelMissingError(`No models in ${spec.categoryId}.`);
    }
    const judge = spec.needsJudge ? pickJudge(ranked, candidates) : null;
    if (spec.needsJudge && !judge) {
      throw new ExampleModelMissingError("Document Q&A needs a judge model that is not one of the three being scored.");
    }
    const inferenceIds = candidates.map((row) => row.inferenceId);
    const modelIds = await this.stagedIds(inferenceIds);
    const judgeModelId = judge ? (await this.stagedIds([judge.inferenceId]))[0] : undefined;
    const rows = await rowsForJob(spec);
    const prompt = matchPromptForJob(spec, rows[0]);
    const dataset = await new GoldenDatasetService(this.db, home.orgId).ensureExampleSlice(
      {
        sampleId: spec.sliceSampleId!,
        teamId: home.teamId.toString(),
        name: `${spec.title} — example`,
        description: spec.description,
        rows,
      },
      actor,
    );
    const created = await this.createEvaluationRun({
      orgId: home.orgId,
      teamId: home.teamId.toString(),
      workspaceId: home.workspaceId.toString(),
      name: spec.title,
      description: spec.description,
      scenarioId: spec.scenarioId,
      datasetId: dataset._id.toString(),
      datasetVersion: dataset.currentVersion || 1,
      modelIds,
      metrics: spec.metrics ?? [],
      judgeModelId,
      actor,
    });
    return {
      sourceRunId: created.runId,
      setup: {
        categoryId: spec.categoryId,
        prompt: prompt.prompt,
        ...(prompt.context ? { context: prompt.context } : {}),
        metrics: spec.metrics,
        inferenceIds,
        modelIds,
        modelNames: candidates.map((row) => row.displayName),
        ...(judgeModelId ? { judgeModelId, judgeInferenceId: judge?.inferenceId } : {}),
        rowCount: rows.length,
        runner: this.exampleRunner(),
      },
    };
  }

  private async enqueueMatch(
    home: PlatformHome,
    spec: ExampleJob,
    actor: ExampleActor,
  ): Promise<{ sourceRunId: string; setup: ExampleSetup }> {
    const ranked = await this.ranked(spec.categoryId, EXAMPLE_MODEL_COUNT);
    const candidates = pickCandidates(ranked, EXAMPLE_MODEL_COUNT);
    if (candidates.length === 0) {
      throw new ExampleModelMissingError(`No models in ${spec.categoryId}.`);
    }
    const rows = await rowsForJob(spec);
    const prompt = matchPromptForJob(spec, rows[0]);
    const matcher = new ModelMatcherService(this.db, home.orgId, {
      backendClient: this.deps?.matcherBackend,
      viewerIsSuperadmin: true,
    });
    const created = await matcher.createAndRun(
      {
        presetId: home.workspaceId.toString(),
        teamId: home.teamId.toString(),
        categoryId: spec.categoryId,
        prompt: prompt.prompt,
        ...(prompt.context ? { context: prompt.context } : {}),
        inferenceIds: candidates.map((row) => row.inferenceId),
        ...this.mockRunOption(),
      },
      actor,
    );
    return {
      sourceRunId: created._id.toString(),
      setup: {
        categoryId: spec.categoryId,
        prompt: prompt.prompt,
        ...(prompt.context ? { context: prompt.context } : {}),
        inferenceIds: candidates.map((row) => row.inferenceId),
        modelIds: [],
        modelNames: candidates.map((row) => row.displayName),
        rowCount: spec.rowCount,
        runner: this.exampleRunner(),
      },
    };
  }

  private exampleRunner(): "mock" | "live" {
    return exampleMockScenario(process.env) ? "mock" : "live";
  }

  private mockRunOption(): { mockScenario: string } | Record<string, never> {
    const mockScenario = exampleMockScenario(process.env);
    return mockScenario ? { mockScenario } : {};
  }

  private async createEvaluationRun(input: {
    orgId: ObjectId;
    teamId: string;
    workspaceId: string;
    name: string;
    description: string;
    scenarioId: string;
    datasetId: string;
    datasetVersion: number;
    modelIds: string[];
    metrics: string[];
    judgeModelId?: string;
    actor: ExampleActor;
    startRun?: boolean;
  }): Promise<{ definitionId: string; runId: string }> {
    const evaluations = new EvaluationService(this.db, input.orgId, {
      backendClient: this.deps?.evaluationBackend,
    });
    const config = {
      metrics: input.metrics,
      runsPerSample: 1,
      ...(input.judgeModelId
        ? { judge: { modelId: input.judgeModelId, temperature: 0 } }
        : {}),
    };
    const definition = await evaluations.createEvaluation(
      {
        draft: true,
        teamId: input.teamId,
        presetId: input.workspaceId,
        name: input.name,
        description: input.description,
        scenarioId: input.scenarioId,
        modelIds: input.modelIds,
        shortlistedModelIds: input.modelIds,
      },
      input.actor,
    );
    await evaluations.updateEvaluation(
      definition._id,
      {
        datasetId: input.datasetId,
        datasetVersion: input.datasetVersion,
        modelIds: input.modelIds,
        shortlistedModelIds: input.modelIds,
        defaultConfig: config,
      },
      input.actor,
    );
    if (input.startRun === false) {
      return { definitionId: definition._id.toString(), runId: "" };
    }
    const run = await evaluations.createRunForDefinition(
      definition._id,
      { trigger: "initial", config },
      input.actor,
    );
    return { definitionId: definition._id.toString(), runId: run._id.toString() };
  }

  private async ranked(categoryId: string, topN: number) {
    const preview = await new ModelScoringService(this.db).previewTopN({ categoryId, topN });
    return preview.models;
  }

  private async stagedIds(inferenceIds: string[]): Promise<string[]> {
    const resolved = await new InferenceRegistryService(this.db).resolveCatalogModelIds(inferenceIds);
    const modelIds = inferenceIds.map((id) => resolved.byInferenceId[id]).filter(Boolean);
    if (modelIds.length !== inferenceIds.length) {
      const missing = inferenceIds.filter((id) => !resolved.byInferenceId[id]);
      throw new ExampleModelMissingError(`No registry model for ${missing.join(", ")}.`);
    }
    return modelIds;
  }

  private async platformOrg(): Promise<{ _id: ObjectId } | null> {
    const org = await this.db.collection(ORGANIZATIONS_COLLECTION).findOne({
      slug: PLATFORM_EXAMPLES_ORG_SLUG,
    });
    return org ? { _id: org._id } : null;
  }

  private async ensurePlatform(actor: ExampleActor): Promise<PlatformHome> {
    let org = await this.db.collection(ORGANIZATIONS_COLLECTION).findOne({
      slug: PLATFORM_EXAMPLES_ORG_SLUG,
    });
    if (!org) {
      const now = new Date();
      try {
        const inserted = await this.db.collection(ORGANIZATIONS_COLLECTION).insertOne({
          name: "WiseStack Examples",
          slug: PLATFORM_EXAMPLES_ORG_SLUG,
          kind: PLATFORM_EXAMPLES_ORG_KIND,
          ownerId: actor.actorId,
          plan: "enterprise",
          settings: { ...DEFAULT_SETTINGS },
          featureFlags: { ...DEFAULT_FEATURE_FLAGS.enterprise },
          status: "active",
          createdAt: now,
          updatedAt: now,
        });
        org = await this.db.collection(ORGANIZATIONS_COLLECTION).findOne({ _id: inserted.insertedId });
      } catch {
        org = await this.db.collection(ORGANIZATIONS_COLLECTION).findOne({
          slug: PLATFORM_EXAMPLES_ORG_SLUG,
        });
      }
    }
    if (!org) throw new ExampleMockModeError("The examples organization could not be created.");
    const orgId = org._id as ObjectId;

    const billingRepo = new BillingRepository(this.db, orgId);
    if (!(await billingRepo.findByOrg())) {
      await billingRepo.create("enterprise");
    }
    const balance = await billingRepo.getBalance();
    if (balance < PLATFORM_EXAMPLE_CREDIT_FLOOR) {
      await new BillingService(this.db, orgId).addCredits(
        PLATFORM_EXAMPLE_CREDIT_GRANT,
        "admin_grant",
        { referenceId: "platform-examples" },
        actor,
      );
    }

    let team = await this.db.collection("teams").findOne({ organizationId: orgId, slug: "general" });
    if (!team) {
      const now = new Date();
      const inserted = await this.db.collection("teams").insertOne({
        organizationId: orgId,
        name: "General",
        slug: "general",
        description: "Default team",
        createdBy: actor.actorId,
        createdAt: now,
        updatedAt: now,
      });
      team = await this.db.collection("teams").findOne({ _id: inserted.insertedId });
    }
    if (!team) throw new ExampleMockModeError("The examples team could not be created.");

    const presets = new PresetRepository(this.db, orgId);
    const existing = (await presets.findByOrg()).find(
      (preset) => preset.presetKind === "workspace" && preset.name === "Examples",
    );
    const workspace =
      existing ??
      (await presets.create(
        {
          presetKind: "workspace",
          name: "Examples",
          teamId: team._id.toString(),
          description: "Shared example runs",
        },
        actor.actorId,
      ));
    return { orgId, teamId: team._id as ObjectId, workspaceId: workspace._id };
  }

  private async deletePlatformRuns(orgId: ObjectId): Promise<void> {
    const datasets = await this.db
      .collection(GOLDEN_DATASETS_COLLECTION)
      .find({ organizationId: orgId, sampleId: { $in: [...EXAMPLE_SLICE_SAMPLE_IDS] } })
      .project({ _id: 1 })
      .toArray();
    const datasetIds = datasets.map((doc) => doc._id);
    if (datasetIds.length > 0) {
      await this.db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).deleteMany({
        datasetId: { $in: datasetIds },
      });
      await this.db.collection(GOLDEN_DATASETS_COLLECTION).deleteMany({
        _id: { $in: datasetIds },
      });
    }
    await this.db.collection(EVALUATION_RESULTS_COLLECTION).deleteMany({ organizationId: orgId });
    await this.db.collection(EVALUATIONS_COLLECTION).deleteMany({ organizationId: orgId });
    await this.db.collection(MODEL_MATCHERS_COLLECTION).deleteMany({ organizationId: orgId });
  }
}
