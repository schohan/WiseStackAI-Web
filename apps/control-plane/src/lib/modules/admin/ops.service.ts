import { type Db, ObjectId } from "mongodb";
import { benchmarkBackend } from "../../config";
import { BillingRepository } from "../../features/billing/workflows/accounts/billing.repository";
import { BenchmarkService } from "../../features/benchmarks/workflows/runs/benchmark.service";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../features/benchmarks/workflows/runs/benchmark.schema";
import { GoldenSynthesisService } from "../../features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { QuickCompareService } from "../../features/quick-compare/workflows/quick-compare/quick-compare.service";
import {
  GOLDEN_SYNTHESIS_JOBS_COLLECTION,
  type GoldenSynthesisJobDocument,
} from "../../features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import {
  ExecutionPlaneAdminClient,
  type ExecutionPlaneHealth,
  type ExecutionPlaneOverview,
} from "./execution-plane-admin.client";
import { BenchmarkBackendClient } from "../benchmark-backend-client/benchmark-backend.client";
import { executionPlaneFetch } from "../execution-plane-client/outbound";
import { SynthesisBackendClient } from "../synthesis-backend-client/synthesis-backend.client";
import { JobQueueRepository } from "../job-queue/job-queue.repository";
import type { QuickCompareJobPayload } from "../../features/quick-compare/workflows/quick-compare/quick-compare-job.schema";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema";
import {
  REGISTRY_REFRESH_JOBS_COLLECTION,
  type RegistryRefreshJobDocument,
} from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema";
import { quickCompareOpsStatus } from "./quick-compare-ops-status";
import {
  formatRunModel,
  formatRunModelList,
  MODEL_NOT_RECORDED,
} from "../platform-models/run-model";
import { STAGED_MODELS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema";

const EXECUTION_RECORD_UNAVAILABLE = "Execution job record is no longer available.";

const ACTIVE_EVAL_STATUSES = new Set(["queued", "running"] as const);
const ACTIVE_SYNTHESIS_STATUSES = new Set<string>(["queued", "parsing", "generating"]);
const ACTIVE_TRIAL_STATUSES = new Set<string>(["queued", "running"]);
const ACTIVE_REGISTRY_REFRESH_STATUSES = new Set<string>(["queued", "running"]);

export interface ListEvalRunsOptions {
  limit: number;
  offset: number;
  organizationId?: ObjectId;
  status?: string;
  search?: string;
}

export interface EvalRunSummary {
  _id: string;
  organizationId: string;
  organizationName: string | null;
  name: string;
  status: string;
  progress: number | null;
  modelCount: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  projectId: string | null;
  definitionId: string | null;
}

export interface QuickCompareJobSummary {
  _id: string;
  organizationId: string;
  organizationName: string | null;
  status: string;
  categoryId: string;
  modelCount: number;
  progress: number | null;
  creditsCharged: number;
  projectId: string | null;
  createdAt: string;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface SynthesisJobSummary {
  _id: string;
  organizationId: string;
  organizationName: string | null;
  status: string;
  mode: string;
  provider: string;
  progress: number;
  draftSampleCount: number;
  creditsEstimated: number;
  creditsCharged: number;
  executionJobId: string | null;
  createdAt: string;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface RegistryRefreshJobSummary {
  _id: string;
  status: string;
  trigger: string;
  sources: string[];
  sourceNames: string[];
  progress: number;
  currentStep: string | null;
  modelsCreated: number;
  modelsUpdated: number;
  modelsSkipped: number;
  totalFetched: number;
  errorCount: number;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface OpsOverview {
  executionPlane: {
    url: string;
    reachable: boolean;
    healthz: ExecutionPlaneHealth | null;
    readyz: ExecutionPlaneHealth | null;
    error?: string;
    inMemory?: ExecutionPlaneOverview;
  };
  controlPlane: {
    evalRunsTotal: number;
    evalRunsActive: number;
    evalRunsByStatus: Record<string, number>;
    synthesisJobsTotal: number;
    synthesisJobsActive: number;
    synthesisJobsByStatus: Record<string, number>;
    trialJobsTotal: number;
    trialJobsActive: number;
    trialJobsByStatus: Record<string, number>;
    registryRefreshJobsTotal: number;
    registryRefreshJobsActive: number;
    registryRefreshJobsByStatus: Record<string, number>;
    recentEvalRuns: EvalRunSummary[];
    recentRegistryRefreshJobs: RegistryRefreshJobSummary[];
  };
}

const EVAL_RUN_BASE_FILTER: Record<string, unknown> = {
  $or: [{ kind: "run" }, { kind: { $exists: false }, status: { $ne: "draft" } }],
};

async function countByStatus(
  db: Db,
  collection: string,
  statusField = "status",
  baseFilter: Record<string, unknown> = {},
): Promise<Record<string, number>> {
  const rows = await db
    .collection(collection)
    .aggregate<{ _id: string; count: number }>([
      { $match: baseFilter },
      { $group: { _id: `$${statusField}`, count: { $sum: 1 } } },
    ])
    .toArray();
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
}

function evalRunFilter(options: ListEvalRunsOptions): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    $or: [
      { kind: "run" },
      { kind: { $exists: false }, status: { $ne: "draft" } },
    ],
  };

  if (options.organizationId) {
    filter.organizationId = options.organizationId;
  }

  if (options.status) {
    filter.status = options.status;
  }

  if (options.search) {
    const searchOr: Record<string, unknown>[] = [
      { name: { $regex: options.search, $options: "i" } },
    ];
    if (ObjectId.isValid(options.search)) {
      searchOr.push({ _id: new ObjectId(options.search) });
    }
    filter.$and = [{ $or: filter.$or as unknown[] }, { $or: searchOr }];
    delete filter.$or;
  }

  return filter;
}

async function orgNameMap(db: Db, orgIds: ObjectId[]): Promise<Map<string, string>> {
  if (orgIds.length === 0) return new Map();
  const orgs = await db
    .collection("organizations")
    .find({ _id: { $in: orgIds } })
    .project({ name: 1 })
    .toArray();
  return new Map(orgs.map((o) => [o._id.toString(), o.name as string]));
}

function isExecutionRecordMissing(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const statusCode = "statusCode" in err ? Number((err as { statusCode: unknown }).statusCode) : NaN;
  const code = "code" in err ? String((err as { code: unknown }).code ?? "") : "";
  const message = err instanceof Error ? err.message : "";
  return statusCode === 404 || code === "not_found" || message === "not_found";
}

function executionPlaneView(input: {
  missing: boolean;
  error: string | null;
  status: unknown;
  detail: unknown;
  trace?: unknown;
  results: unknown;
  executionJobId?: string;
}): Record<string, unknown> {
  if (input.missing) {
    return {
      availability: "missing",
      message: EXECUTION_RECORD_UNAVAILABLE,
      status: null,
      detail: null,
      trace: null,
      results: null,
      error: null,
      ...(input.executionJobId ? { executionJobId: input.executionJobId } : {}),
    };
  }
  return {
    availability: input.error ? "unreachable" : "available",
    message: null,
    status: input.status,
    detail: input.detail,
    ...(input.trace !== undefined ? { trace: input.trace } : {}),
    results: input.results,
    error: input.error,
    ...(input.executionJobId ? { executionJobId: input.executionJobId } : {}),
  };
}

async function benchmarkCreditTotals(
  db: Db,
  organizationId: ObjectId,
  benchmarkId: ObjectId,
): Promise<{ creditsCharged: number; creditsRefunded: number }> {
  const repo = new BillingRepository(db, organizationId);
  const [charges, refunds] = await Promise.all([
    repo.getUsageHistory({ benchmarkId, reason: "benchmark_run", limit: 100 }),
    repo.getUsageHistory({ benchmarkId, reason: "refund", limit: 100 }),
  ]);
  return {
    creditsCharged: charges.reduce((sum, row) => sum + Math.abs(row.amount), 0),
    creditsRefunded: refunds.reduce((sum, row) => sum + Math.abs(row.amount), 0),
  };
}

async function evalModelsLabel(db: Db, doc: BenchmarkDocument): Promise<string> {
  if (doc.modelSnapshots?.length) return formatRunModelList(doc.modelSnapshots);
  const ids = doc.modelIds ?? [];
  if (ids.length === 0) return MODEL_NOT_RECORDED;
  const models = await db
    .collection<{ _id: ObjectId; displayName?: string }>(STAGED_MODELS_COLLECTION)
    .find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
    .toArray();
  const names = new Map(models.map((model) => [model._id.toString(), model.displayName]));
  return ids
    .map((id) => {
      const key = id.toString();
      const name = names.get(key);
      return name ? `${name} (${key})` : `Unknown model (${key})`;
    })
    .join(", ");
}

function quickCompareModelsLabel(doc: QuickCompareDocument): string {
  if (!doc.models?.length) return MODEL_NOT_RECORDED;
  const prefix = doc.runner === "mock" ? "Mock runner. " : "";
  const lines = doc.models.map((model) => {
    const served = doc.outputs?.find((output) => output.inferenceId === model.inferenceId)?.usage?.model;
    const servedNote = served && served !== model.inferenceId ? `, served ${served}` : "";
    return `${model.displayName} (${model.inferenceId}${servedNote})`;
  });
  return `${prefix}${lines.join(", ")}`;
}

function toEvalRunSummary(doc: BenchmarkDocument, orgNames: Map<string, string>): EvalRunSummary {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    organizationName: orgNames.get(doc.organizationId.toString()) ?? null,
    name: doc.name,
    status: doc.status,
    progress:
      doc.progress?.total && doc.progress.total > 0
        ? doc.progress.completed / doc.progress.total
        : null,
    modelCount: doc.modelIds?.length ?? 0,
    startedAt: doc.startedAt?.toISOString() ?? null,
    completedAt: doc.completedAt?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
    projectId: doc.projectId?.toString() ?? null,
    definitionId: doc.definitionId?.toString() ?? null,
  };
}

function toSynthesisSummary(
  doc: GoldenSynthesisJobDocument,
  orgNames: Map<string, string>,
): SynthesisJobSummary {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    organizationName: orgNames.get(doc.organizationId.toString()) ?? null,
    status: doc.status,
    mode: doc.mode,
    provider: doc.provider,
    progress: doc.progress,
    draftSampleCount: doc.draftSamples?.length ?? 0,
    creditsEstimated: doc.creditsEstimated,
    creditsCharged: doc.creditsCharged,
    executionJobId: doc.executionJobId ?? null,
    createdAt: doc.createdAt.toISOString(),
    completedAt: doc.completedAt?.toISOString() ?? null,
    errorMessage: doc.errorMessage ?? null,
  };
}

function toQuickCompareSummary(
  doc: QuickCompareDocument,
  orgNames: Map<string, string>,
): QuickCompareJobSummary {
  return {
    _id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    organizationName: orgNames.get(doc.organizationId.toString()) ?? null,
    status: quickCompareOpsStatus({
      status: doc.status,
      modelCount: doc.models?.length ?? 0,
      outputs: doc.outputs ?? [],
      errorMessage: doc.errorMessage,
    }),
    categoryId: doc.categoryId,
    modelCount: doc.models?.length ?? 0,
    progress:
      doc.progress?.total && doc.progress.total > 0
        ? doc.progress.completed / doc.progress.total
        : null,
    creditsCharged: doc.creditsCharged,
    projectId: doc.projectId?.toString() ?? null,
    createdAt: doc.createdAt.toISOString(),
    completedAt: doc.completedAt?.toISOString() ?? null,
    errorMessage: doc.errorMessage ?? null,
  };
}

function toRegistryRefreshSummary(
  doc: RegistryRefreshJobDocument,
): RegistryRefreshJobSummary {
  return {
    _id: doc._id.toString(),
    status: doc.status,
    trigger: doc.trigger,
    sources: doc.sources,
    sourceNames: doc.sourceNames ?? [],
    progress: doc.progress,
    currentStep: doc.currentStep ?? null,
    modelsCreated: doc.stats?.modelsCreated ?? 0,
    modelsUpdated: doc.stats?.modelsUpdated ?? 0,
    modelsSkipped: doc.stats?.modelsSkipped ?? 0,
    totalFetched: doc.stats?.totalFetched ?? 0,
    errorCount: doc.stats?.errors?.length ?? 0,
    errorMessage: doc.errorMessage ?? null,
    createdAt: doc.createdAt.toISOString(),
    startedAt: doc.startedAt?.toISOString() ?? null,
    completedAt: doc.completedAt?.toISOString() ?? null,
  };
}

export async function getOpsOverview(db: Db): Promise<OpsOverview> {
  const epClient = new ExecutionPlaneAdminClient();
  const health = await epClient.probeHealth();

  let inMemory: ExecutionPlaneOverview | undefined;
  if (health.reachable) {
    try {
      inMemory = await epClient.getOverview();
    } catch {
      // health probe succeeded but admin API may be unavailable on older builds
    }
  }

  const evalCol = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);

  const [
    evalRunsTotal,
    evalRunsActive,
    evalRunsByStatus,
    synthesisJobsTotal,
    synthesisJobsActive,
    synthesisJobsByStatus,
    trialJobsTotal,
    trialJobsActive,
    trialJobsByStatus,
    registryRefreshJobsTotal,
    registryRefreshJobsActive,
    registryRefreshJobsByStatus,
    recentEvalDocs,
    recentRegistryRefreshDocs,
  ] = await Promise.all([
    evalCol.countDocuments(EVAL_RUN_BASE_FILTER),
    evalCol.countDocuments({
      ...EVAL_RUN_BASE_FILTER,
      status: { $in: [...ACTIVE_EVAL_STATUSES] },
    }),
    countByStatus(db, BENCHMARKS_COLLECTION, "status", EVAL_RUN_BASE_FILTER),
    db.collection(GOLDEN_SYNTHESIS_JOBS_COLLECTION).countDocuments({}),
    db.collection(GOLDEN_SYNTHESIS_JOBS_COLLECTION).countDocuments({
      status: { $in: [...ACTIVE_SYNTHESIS_STATUSES] },
    }),
    countByStatus(db, GOLDEN_SYNTHESIS_JOBS_COLLECTION),
    db.collection(QUICK_COMPARES_COLLECTION).countDocuments({}),
    db.collection(QUICK_COMPARES_COLLECTION).countDocuments({
      status: { $in: [...ACTIVE_TRIAL_STATUSES] },
    }),
    countByStatus(db, QUICK_COMPARES_COLLECTION),
    db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).countDocuments({}),
    db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).countDocuments({
      status: { $in: [...ACTIVE_REGISTRY_REFRESH_STATUSES] },
    }),
    countByStatus(db, REGISTRY_REFRESH_JOBS_COLLECTION),
    evalCol.find(EVAL_RUN_BASE_FILTER).sort({ createdAt: -1 }).limit(10).toArray(),
    db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray(),
  ]);

  const recentOrgIds = [...new Set(recentEvalDocs.map((doc) => doc.organizationId))];
  const recentOrgNames = await orgNameMap(db, recentOrgIds);

  return {
    executionPlane: {
      url: epClient.url,
      reachable: health.reachable,
      healthz: health.healthz,
      readyz: health.readyz,
      error: health.error,
      inMemory,
    },
    controlPlane: {
      evalRunsTotal,
      evalRunsActive,
      evalRunsByStatus,
      synthesisJobsTotal,
      synthesisJobsActive,
      synthesisJobsByStatus,
      trialJobsTotal,
      trialJobsActive,
      trialJobsByStatus,
      registryRefreshJobsTotal,
      registryRefreshJobsActive,
      registryRefreshJobsByStatus,
      recentEvalRuns: recentEvalDocs.map((doc) => toEvalRunSummary(doc, recentOrgNames)),
      recentRegistryRefreshJobs: recentRegistryRefreshDocs.map(toRegistryRefreshSummary),
    },
  };
}

export async function listEvalRunsForAdmin(
  db: Db,
  options: ListEvalRunsOptions,
): Promise<{ runs: EvalRunSummary[]; total: number }> {
  const filter = evalRunFilter(options);
  const col = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);

  const [docs, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(options.offset).limit(options.limit).toArray(),
    col.countDocuments(filter),
  ]);

  const orgIds = [...new Set(docs.map((d) => d.organizationId))];
  const orgNames = await orgNameMap(db, orgIds);

  return {
    runs: docs.map((doc) => toEvalRunSummary(doc, orgNames)),
    total,
  };
}

export async function getEvalRunDetailForAdmin(
  db: Db,
  runId: string,
): Promise<Record<string, unknown> | null> {
  if (!ObjectId.isValid(runId)) return null;

  const doc = await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOne({
    _id: new ObjectId(runId),
    $or: [{ kind: "run" }, { kind: { $exists: false }, status: { $ne: "draft" } }],
  });
  if (!doc) return null;

  let current = doc;
  const orgNames = await orgNameMap(db, [current.organizationId]);
  const backend = new BenchmarkBackendClient();
  const epAdmin = new ExecutionPlaneAdminClient();

  let backendStatus: unknown = null;
  let backendDetail: unknown = null;
  let backendTrace: unknown = null;
  let backendResults: unknown = null;
  let backendError: string | null = null;
  let missing = false;

  try {
    backendStatus = await backend.getStatus(runId);
  } catch (err) {
    if (isExecutionRecordMissing(err) && (current.status === "queued" || current.status === "running")) {
      try {
        const service = new BenchmarkService(db, current.organizationId);
        const updated = await service.syncFromBackend(current._id);
        if (updated) current = updated;
      } catch {
        // The panel still reports that the execution record is gone.
      }
      missing = true;
    } else if (isExecutionRecordMissing(err)) {
      missing = true;
    } else {
      backendError = err instanceof Error ? err.message : "status unavailable";
    }
  }

  if (!missing) {
    try {
      backendDetail = await epAdmin.getEvalJob(runId);
    } catch {
      // job may have aged out of in-memory registry
    }

    if (backendStatus && typeof backendStatus === "object" && "status" in backendStatus) {
      const status = (backendStatus as { status: string }).status;
      if (status === "completed") {
        try {
          backendResults = await backend.getResults(runId);
        } catch {
          // ignore
        }
      }
    }

    try {
      const traceUrl = `${benchmarkBackend.baseUrl.replace(/\/$/, "")}/evals/${encodeURIComponent(runId)}/trace`;
      const traceRes = await executionPlaneFetch(traceUrl, {
        method: "GET",
        token: benchmarkBackend.token,
      });
      if (traceRes.ok) {
        backendTrace = await traceRes.json();
      }
    } catch {
      // trace endpoint optional
    }
  }

  const credits = await benchmarkCreditTotals(db, current.organizationId, current._id);
  const modelsLabel = await evalModelsLabel(db, current);

  return {
    controlPlane: {
      ...toEvalRunSummary(current, orgNames),
      modelsLabel,
      config: current.config ?? null,
      summary: current.summary ?? null,
      progress: current.progress ?? null,
      runTrigger: current.runTrigger ?? null,
      scenarioId: current.scenarioId ?? null,
      errorMessage: current.errorMessage ?? null,
      failureCode: current.failureCode ?? null,
      failureDetail: current.failureDetail ?? null,
      failureSource: current.failureSource ?? null,
      creditsCharged: credits.creditsCharged,
      creditsRefunded: credits.creditsRefunded,
    },
    executionPlane: executionPlaneView({
      missing,
      error: backendError,
      status: backendStatus,
      detail: backendDetail,
      trace: backendTrace,
      results: backendResults,
    }),
  };
}

export interface ListSynthesisJobsOptions {
  limit: number;
  offset: number;
  organizationId?: ObjectId;
  status?: string;
}

export async function listSynthesisJobsForAdmin(
  db: Db,
  options: ListSynthesisJobsOptions,
): Promise<{ jobs: SynthesisJobSummary[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.organizationId) filter.organizationId = options.organizationId;
  if (options.status) filter.status = options.status;

  const col = db.collection<GoldenSynthesisJobDocument>(GOLDEN_SYNTHESIS_JOBS_COLLECTION);
  const [docs, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(options.offset).limit(options.limit).toArray(),
    col.countDocuments(filter),
  ]);

  const orgIds = [...new Set(docs.map((d) => d.organizationId))];
  const orgNames = await orgNameMap(db, orgIds);

  return {
    jobs: docs.map((doc) => toSynthesisSummary(doc, orgNames)),
    total,
  };
}

export async function getSynthesisJobDetailForAdmin(
  db: Db,
  jobId: string,
): Promise<Record<string, unknown> | null> {
  if (!ObjectId.isValid(jobId)) return null;

  const doc = await db
    .collection<GoldenSynthesisJobDocument>(GOLDEN_SYNTHESIS_JOBS_COLLECTION)
    .findOne({ _id: new ObjectId(jobId) });
  if (!doc) return null;

  let current = doc;
  const orgNames = await orgNameMap(db, [current.organizationId]);
  const executionJobId = current.executionJobId ?? current._id.toString();
  const backend = new SynthesisBackendClient();
  const epAdmin = new ExecutionPlaneAdminClient();

  let backendStatus: unknown = null;
  let backendDetail: unknown = null;
  let backendResults: unknown = null;
  let backendError: string | null = null;
  let missing = false;

  try {
    backendStatus = await backend.getStatus(executionJobId);
  } catch (err) {
    if (isExecutionRecordMissing(err) && ACTIVE_SYNTHESIS_STATUSES.has(current.status)) {
      try {
        current = await new GoldenSynthesisService(db, current.organizationId).syncJob(current._id);
      } catch {
        // The panel still reports that the execution record is gone.
      }
      missing = true;
    } else if (isExecutionRecordMissing(err)) {
      missing = true;
    } else {
      backendError = err instanceof Error ? err.message : "status unavailable";
    }
  }

  if (!missing) {
    try {
      backendDetail = await epAdmin.getSynthesisJob(executionJobId);
    } catch {
      // aged out
    }
  }

  if (
    backendStatus &&
    typeof backendStatus === "object" &&
    "status" in backendStatus &&
    (backendStatus as { status: string }).status === "ready_for_review"
  ) {
    try {
      backendResults = await backend.getResults(executionJobId);
    } catch {
      // ignore
    }
  }

  return {
    controlPlane: {
      ...toSynthesisSummary(current, orgNames),
      options: current.options,
      contexts: current.contexts ?? null,
      documentIds: current.documentIds?.map((id) => id.toString()) ?? null,
      datasetName: current.datasetName ?? null,
      modelsLabel: current.model ? formatRunModel(current.model) : MODEL_NOT_RECORDED,
      draftSamplesPreview: current.draftSamples?.slice(0, 5) ?? [],
      draftSamplesTotal: current.draftSamples?.length ?? 0,
    },
    executionPlane: executionPlaneView({
      missing,
      error: backendError,
      status: backendStatus,
      detail: backendDetail,
      results: backendResults,
      executionJobId,
    }),
  };
}

export async function getExecutionPlaneJobs(): Promise<{
  evals: Record<string, unknown>[];
  synthesis: Record<string, unknown>[];
  trials: Record<string, unknown>[];
  overview: ExecutionPlaneOverview | null;
  error?: string;
}> {
  const client = new ExecutionPlaneAdminClient();
  try {
    const [overview, evalsRes, synthesisRes, trialsRes] = await Promise.all([
      client.getOverview(),
      client.listEvalJobs(),
      client.listSynthesisJobs(),
      client.listQuickCompareJobs(),
    ]);
    return {
      overview,
      evals: evalsRes.jobs,
      synthesis: synthesisRes.jobs,
      trials: trialsRes.jobs,
    };
  } catch (err) {
    return {
      overview: null,
      evals: [],
      synthesis: [],
      trials: [],
      error: err instanceof Error ? err.message : "failed to load execution plane jobs",
    };
  }
}

export async function cancelEvalRunOnBackend(runId: string): Promise<{ cancelled: boolean }> {
  const backend = new BenchmarkBackendClient();
  const result = await backend.cancelRun(runId);
  return { cancelled: result.cancelled };
}

export async function cancelSynthesisJobOnBackend(jobId: string): Promise<{ cancelled: boolean }> {
  const backend = new SynthesisBackendClient();
  const result = await backend.cancelJob(jobId);
  return { cancelled: result.cancelled };
}

export interface ListQuickCompareJobsOptions {
  limit: number;
  offset: number;
  organizationId?: ObjectId;
  status?: string;
}

export async function listQuickCompareJobsForAdmin(
  db: Db,
  options: ListQuickCompareJobsOptions,
): Promise<{ jobs: QuickCompareJobSummary[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.organizationId) filter.organizationId = options.organizationId;
  if (options.status) filter.status = options.status;

  const col = db.collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION);
  const [docs, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(options.offset).limit(options.limit).toArray(),
    col.countDocuments(filter),
  ]);

  const orgIds = [...new Set(docs.map((d) => d.organizationId))];
  const orgNames = await orgNameMap(db, orgIds);

  return {
    jobs: docs.map((doc) => toQuickCompareSummary(doc, orgNames)),
    total,
  };
}

export async function getQuickCompareJobDetailForAdmin(
  db: Db,
  jobId: string,
): Promise<Record<string, unknown> | null> {
  if (!ObjectId.isValid(jobId)) return null;

  const doc = await db
    .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
    .findOne({ _id: new ObjectId(jobId) });
  if (!doc) return null;

  let current = doc;
  const orgNames = await orgNameMap(db, [current.organizationId]);
  const executionJobId = current.executionJobId ?? null;
  const queue = new JobQueueRepository(db);
  const job = executionJobId && ObjectId.isValid(executionJobId) ? await queue.get(new ObjectId(executionJobId)) : null;
  if (!job && ACTIVE_TRIAL_STATUSES.has(current.status)) {
    try {
      current = await new QuickCompareService(db, current.organizationId, {
        viewerIsSuperadmin: true,
      }).reconcileWithJob(current._id);
    } catch {
      // The panel still reports that the job record is gone.
    }
  }
  const jobView = job
    ? {
        status: job.status,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        cancelRequested: job.cancelRequested,
        leaseOwner: job.leaseOwner,
        leaseExpiresAt: job.leaseExpiresAt?.toISOString() ?? null,
        lastError: job.lastError ?? null,
        createdAt: job.createdAt.toISOString(),
        startedAt: job.startedAt?.toISOString() ?? null,
        finishedAt: job.finishedAt?.toISOString() ?? null,
      }
    : null;

  return {
    controlPlane: {
      ...toQuickCompareSummary(current, orgNames),
      prompt: current.prompt,
      context: current.context ?? null,
      models: current.models,
      outputs: current.outputs,
      modelsLabel: quickCompareModelsLabel(current),
      runner: current.runner ?? null,
      winnerInferenceId: current.winnerInferenceId ?? null,
      winnerModelId: current.winnerModelId ?? null,
      creditsEstimated: current.creditsEstimated,
      executionJobId: current.executionJobId ?? null,
    },
    // The worker's job record. Finished jobs are kept for 7 days.
    executionPlane: executionPlaneView({
      missing: !job,
      error: null,
      status: jobView,
      detail: job?.payload ?? null,
      results: null,
      ...(executionJobId ? { executionJobId } : {}),
    }),
  };
}

/** Cancels a match's job. A job still waiting is cancelled at once and the match with it. */
export async function cancelQuickCompareJobForAdmin(db: Db, jobId: string): Promise<{ cancelled: boolean }> {
  if (!ObjectId.isValid(jobId)) return { cancelled: false };
  const queue = new JobQueueRepository(db);
  const job = await queue.get(new ObjectId(jobId));
  if (!job) return { cancelled: false };
  const outcome = await queue.requestCancel(job._id);
  if (outcome === "cancelled") {
    const payload = job.payload as QuickCompareJobPayload;
    await new QuickCompareService(db, new ObjectId(payload.organizationId), { viewerIsSuperadmin: true }).recordRunUpdate(
      new ObjectId(payload.trialId),
      payload.runId,
      { status: "cancelled" },
    );
  }
  return { cancelled: outcome === "cancelled" || outcome === "cancel_requested" };
}

export interface ListRegistryRefreshJobsOptions {
  limit: number;
  offset: number;
  status?: string;
  createdFrom?: Date;
  createdTo?: Date;
  platformJobId?: string;
  sourceId?: string;
}

export async function listRegistryRefreshJobsForAdmin(
  db: Db,
  options: ListRegistryRefreshJobsOptions,
): Promise<{ jobs: RegistryRefreshJobSummary[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.status) filter.status = options.status;
  if (options.sourceId) {
    if (!ObjectId.isValid(options.sourceId)) return { jobs: [], total: 0 };
    const sourceId = new ObjectId(options.sourceId);
    filter.$or = [{ providerConnectionId: sourceId }, { providerConnectionIds: sourceId }];
  }
  if (options.platformJobId && ObjectId.isValid(options.platformJobId)) {
    filter.platformJobId = new ObjectId(options.platformJobId);
  }
  if (options.createdFrom || options.createdTo) {
    const createdAt: Record<string, Date> = {};
    if (options.createdFrom) createdAt.$gte = options.createdFrom;
    if (options.createdTo) createdAt.$lte = options.createdTo;
    filter.createdAt = createdAt;
  }

  const col = db.collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION);
  const [docs, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(options.offset).limit(options.limit).toArray(),
    col.countDocuments(filter),
  ]);

  return {
    jobs: docs.map(toRegistryRefreshSummary),
    total,
  };
}

export async function getRegistryRefreshJobDetailForAdmin(
  db: Db,
  jobId: string,
): Promise<Record<string, unknown> | null> {
  if (!ObjectId.isValid(jobId)) return null;

  const doc = await db
    .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
    .findOne({ _id: new ObjectId(jobId) });
  if (!doc) return null;

  return {
    controlPlane: {
      ...toRegistryRefreshSummary(doc),
      stats: doc.stats,
      cancelledAt: doc.cancelledAt?.toISOString() ?? null,
    },
  };
}

/** Start a new run for the definition behind this run. Charges the tenant. */
export async function rerunEvalRunForAdmin(
  db: Db,
  runId: string,
  actorId: string,
  headers: Headers,
): Promise<{ runId: string; definitionId: string }> {
  if (!ObjectId.isValid(runId) || !ObjectId.isValid(actorId)) {
    throw new Error("Invalid run id");
  }
  const doc = await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOne({
    _id: new ObjectId(runId),
  });
  if (!doc) throw new Error("Run not found");
  const service = new BenchmarkService(db, doc.organizationId);
  const definition = await service.resolveDefinition(doc._id);
  if (!definition) throw new Error("Benchmark definition not found");
  const run = await service.createRunForDefinition(
    definition._id,
    { trigger: "manual_rerun" },
    { actorId: new ObjectId(actorId), headers },
  );
  return { runId: run._id.toString(), definitionId: definition._id.toString() };
}

