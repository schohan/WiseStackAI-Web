import { spendableCredits } from "../../../billing/workflows/accounts/credit-limits";
import { assertModelsMeetOrgAccess, hostPricesFor, hostRoutingFor, modelsOutsideOrgAccess } from "../../../../modules/model-access/model-access";
import { CaseFileService } from "../../../golden-datasets/workflows/case-files/case-files";
import { caseFileIds, caseFileRunProblem } from "./case-file-run";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { BillingRepository } from "../../../billing/workflows/accounts/billing.repository";
import { InsufficientCreditsError, TIER_LIMITS } from "../../../billing/workflows/accounts/billing.schema";
import {
  refundLedgerOptions,
  selectChargeToReverse,
  buildEqualModelLines,
} from "../../../spend/workflows/reporting/credit-spend-lines";
import {
  benchmarkCostSourceKey,
  recordProviderCosts,
  routeForProvider,
} from "../../../spend/workflows/provider-cost/provider-cost.service";
import {
  estimateBenchmarkCredits,
  evalChecksFromMetrics,
  type EvalCheckFlags,
} from "../../../billing/workflows/accounts/credit-costs";
import { formatCreditOutcomes } from "../../../billing/workflows/accounts/credit-outcomes";
import { GoldenDatasetRepository } from "../../../golden-datasets/workflows/datasets/golden-dataset.repository";
import { hasKnownPrice, resolveModelPricing, sumCosts } from "../../../model-registry/workflows/catalog/model-pricing";
import { resolveInferenceId } from "../../../model-registry/workflows/catalog/staged-to-inference";
import {
  STAGED_MODELS_COLLECTION,
  PROVIDERS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { BenchmarkScenarioService } from "../../../../modules/benchmark-scenarios/benchmark-scenario.service";
import { inferSuggestedMetrics, metricsForDispatch } from "../../../golden-datasets/workflows/datasets/dataset-metrics";
import { presentSample } from "../../../golden-datasets/workflows/datasets/dataset-profile";
import { assignModelRanks, rankingQuality } from "./model-ranking";
import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge } from "./benchmark.schema";
import type {
  Recommendation,
  RecommendationTier,
} from "../../../../modules/recommendation-engine/recommendation.schema";
import { inference } from "../../../../config";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { credentialsByCatalogProviderId } from "../../../model-ingestion/workflows/source-management/resolve-credentials";
import type { BenchmarkRunInput } from "../runtime/benchmark-runtime";
import type { BenchmarkResultRow } from "../runtime/result-rows";
import { BENCHMARK_RUN_JOB, benchmarkRunActiveKey, type BenchmarkRunJobPayload } from "./benchmark-job.schema";
import { benchmarkRunInput } from "./benchmark-run-input";
import { refusedRunControl } from "./run-controls";
import {
  classifyBenchmarkFailure,
  BENCHMARK_INTERNAL_FAILURE_MESSAGE,
  type BenchmarkFailureSource,
} from "./benchmark-failure-message";
import { benchmarkLogIds, benchmarkTrace } from "./benchmark-trace";
import { findApprovalWatches, findApprovalsToReplace, supersedePreviousApprovals } from "./approval-supersede";
import { isSupersededApproval } from "../../../../find/approval-scope";
import { BenchmarkPromptChoiceError } from "./prompt-choice";
import { ProjectRepository } from "../../../../modules/projects/project.repository";
import { assertModelsMeetProjectCompliance } from "../../../../modules/projects/project-model-filter";
import { PromptTemplateService } from "../../../../modules/prompts/prompt.service";
import { describeMissingSlots, missingTemplateSlots } from "../../../../prompt-template-render";
import { criteriaDatasetProblem, extractionDatasetProblem, FIELD_METRIC_IDS, type DatasetField } from "../../../../dataset-task-types";
import { ProjectNotFoundError, DatasetNotInProjectError } from "../../../../modules/projects/project.schema";
import { getDriftAccess } from "../../../drift/workflows/watch/drift-access";
import { DriftRepository } from "../../../drift/workflows/watch/drift.repository";
import { BenchmarkRepository } from "./benchmark.repository";
import {
  type BenchmarkDocument,
  type BenchmarkPromptChoice,
  type BenchmarkPromptSnapshot,
  type BenchmarkResultDocument,
  type BenchmarkResultFilters,
  type BenchmarkSummary,
  type BenchmarkTraceDocument,
  type BenchmarkTraceFilters,
  type CreateBenchmarkInput,
  type UpdateBenchmarkInput,
  type CreateBenchmarkRunInput,
  type ModelResult,
  type SharedWith,
  type BenchmarkRunTrigger,
  type BenchmarkTraceEvent,
  BenchmarkNotFoundError,
  BenchmarkLimitError,
  BenchmarkInvalidStateError,
  BENCHMARKS_COLLECTION,
} from "./benchmark.schema";
import {
  DRIFT_WATCH_TYPES,
  DEFAULT_DRIFT_WATCH_TYPES,
  type BenchmarkCanonicalDatasetLink,
  type BenchmarkApprovedModel,
  type BenchmarkRecommendation,
  BenchmarkRecommendationReviewError,
  withEvent,
  type BenchmarkDriftWatchConfig,
  type DriftWatchType,
  BenchmarkApproveModelError,
  BenchmarkDriftWatchError,
} from "./benchmark-governance.schema";
import {
  DatasetNotFoundError,
  type GoldenDatasetSample,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import {
  meetsBudget,
  observedTestRunCost,
  platformCredits,
  projectCost,
} from "../../../finops/workflows/portfolio/cost-projection";
import type { WorkloadProfileDocument } from "../../../finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../../finops/workflows/portfolio/workload-profile.service";
import type { ProjectedCost } from "../../../finops/workflows/portfolio/cost-projection.schema";
import { CostGuardrailService } from "../../../finops/workflows/portfolio/cost-guardrail.service";
import type { RunModelRunner } from "../../../../modules/platform-models/run-model";
import { uniqueIds, projectOwnerFor } from "../../../../modules/notification/notification-recipients";
import { describePiiTotals, piiScanIsSettled, scanSamples } from "../../../golden-datasets/workflows/datasets/pii-scan";
import { getPiiPolicy } from "../../../golden-datasets/workflows/datasets/pii-policy";
import { decisionApprovers, getApprovalSettings, proposerMayFinalize, settingsAllowApprover } from "./approval-settings";
import { QuickCompareRepository } from "../../../quick-compare/workflows/quick-compare/quick-compare.repository";
import { InferenceRegistryService } from "../../../model-registry/workflows/catalog/inference-registry.service";
import {
  checkNoBenchmarkReason,
  decisionRecord,
  DecisionWithoutBenchmarkError,
  shortlistedModel,
} from "./decision-without-benchmark";
import { ComplianceService } from "../../../../modules/compliance/compliance.service";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { WebhookService } from "../../../../modules/webhook/webhook.service";
import type {
  BenchmarkBaseline,
  BenchmarkDataPolicy,
  BenchmarkGateOutcome,
  BenchmarkGovernanceDecision,
} from "./benchmark-governance.schema";
import { casesToRun, limitCases } from "./run-profile";
import { getRunLimit, requireAllowedFrequency } from "../../../../modules/run-limits/run-limits";
import { nextRunAt, type RunFrequency, type RunLimit } from "../../../../run-frequency";

// ── Types ────────────────────────────────────────────────────────────

interface BenchmarkContext {
  headers: Headers;
  actorId: ObjectId;
}

/** A benchmark's repeat runs, with the limit on them and what each costs. */
export interface BenchmarkScheduleView {
  schedule: {
    frequency: RunFrequency;
    since: string;
    lastRunAt: string | null;
    nextRunAt: string;
    problem: string | null;
  } | null;
  limit: RunLimit;
  /** Null when the benchmark can't be priced yet. */
  creditsPerRun: number | null;
}

function isBenchmarkDefinition(doc: BenchmarkDocument): boolean {
  return (
    doc.kind === "definition" ||
    (!doc.kind && (doc.status === "draft" || doc.status === "archived"))
  );
}

function omitArchivedFamily(rows: BenchmarkDocument[]): BenchmarkDocument[] {
  const archivedIds = new Set(
    rows
      .filter((row) => row.status === "archived")
      .map((row) => row._id.toString()),
  );
  if (archivedIds.size === 0) return rows;
  return rows.filter((row) => {
    if (archivedIds.has(row._id.toString())) return false;
    if (row.definitionId && archivedIds.has(row.definitionId.toString())) return false;
    return true;
  });
}

// ── Service ──────────────────────────────────────────────────────────

export class BenchmarkService {
  private repo: BenchmarkRepository;
  private datasetRepo: GoldenDatasetRepository;
  private auditRepo: AuditLogRepository;
  private billingRepo: BillingRepository;
  private scenarioService: BenchmarkScenarioService;
  private jobs: JobQueueRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new BenchmarkRepository(db, orgId);
    this.datasetRepo = new GoldenDatasetRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.billingRepo = new BillingRepository(db, orgId);
    this.scenarioService = new BenchmarkScenarioService(db);
    this.jobs = new JobQueueRepository(db);
  }

  /**
   * Compute estimated credit cost for a benchmark (models × samples).
   * Used before run to check balance and for UI estimate.
   */
  static estimateCreditCost(
    modelCount: number,
    sampleCount: number,
    options?: {
      runsPerSample?: number;
      checks?: EvalCheckFlags;
      driftReEval?: boolean;
      metrics?: string[];
    },
  ): number {
    const checks =
      options?.checks ??
      (options?.metrics ? evalChecksFromMetrics(options.metrics) : {});
    return estimateBenchmarkCredits(modelCount, sampleCount, checks, {
      runsPerSample: options?.runsPerSample,
      driftReEval: options?.driftReEval,
    });
  }

  async createBenchmark(
    input: CreateBenchmarkInput,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const isDraft = input.draft === true;

    if (input.scenarioId) {
      // Throws BenchmarkScenarioNotFoundError for an id the catalog doesn't know.
      const scenario = await this.scenarioService.getScenario(input.scenarioId);
      if (input.config && input.config.metrics.length === 0) {
        input.config.metrics = scenario.evalMetrics;
      }
    }

    if (!isDraft) {
      const dataset = await this.datasetRepo.findById(
        new ObjectId(input.datasetId!),
      );
      if (!dataset) {
        throw new BenchmarkNotFoundError(
          `Dataset "${input.datasetId}" not found`,
        );
      }
      if (!input.projectId || !dataset.projectId.equals(new ObjectId(input.projectId))) {
        throw new DatasetNotInProjectError();
      }

      const versionNumber = input.datasetVersion ?? 1;
      const versionRef = dataset.versions.find((v) => v.version === versionNumber);
      if (!versionRef) {
        throw new BenchmarkNotFoundError(
          `Dataset version ${input.datasetVersion} not found`,
        );
      }

      if (input.config && input.config.metrics.length === 0) {
        let versionSamples;
        if (!dataset.isSample || !dataset.sampleId) {
          const versionDoc = await this.datasetRepo.getVersionByNumber(
            new ObjectId(input.datasetId!),
            versionNumber,
          );
          versionSamples = versionDoc?.samples;
        }
        input.config.metrics = inferSuggestedMetrics(
          { isSample: dataset.isSample, sampleId: dataset.sampleId, taskType: dataset.taskType, fieldSchema: dataset.fieldSchema },
          versionSamples,
        );
      }

      if (!input.scenarioId && dataset.sampleId) {
        input.scenarioId = dataset.sampleId;
      }

      await this.validateModelsExist(input.modelIds ?? []);
      await this.assertJudgeAllowed(input.config?.judge?.modelId, input.projectId);
      await this.checkBenchmarkLimit();
    } else if (input.modelIds?.length) {
      await this.validateModelsExist(input.modelIds);
    }

    input.promptChoice = await this.initialPromptChoice(input.projectId, input.promptChoice);
    const benchmark = await this.repo.create(input, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.create",
        resourceType: "benchmark",
        resourceId: benchmark._id,
        after: { name: benchmark.name, status: benchmark.status },
        headers: ctx.headers,
      }),
    );

    return benchmark;
  }

  async runBenchmark(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const benchmark = await this.repo.findById(benchmarkId);
    const log = benchmarkTrace("service.runBenchmark", {
      orgId: this.orgId.toString(),
      userId: ctx.actorId.toString(),
      ...benchmarkLogIds(benchmark ?? { _id: benchmarkId }),
    });
    log.info("run benchmark started");
    if (!benchmark) {
      log.warn("benchmark not found");
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    const status = benchmark.status as string;
    if (status !== "queued" && status !== "pending") {
      log.warn({ status: benchmark.status }, "invalid state for run");
      throw new BenchmarkInvalidStateError(benchmark.status, "run");
    }

    if (!benchmark.datasetId || benchmark.datasetVersion == null || !benchmark.config) {
      throw new BenchmarkInvalidStateError(benchmark.status, "run");
    }

    const versionDoc = await this.datasetRepo.getVersionByNumber(
      benchmark.datasetId,
      benchmark.datasetVersion,
    );
    if (versionDoc && (await getPiiPolicy(this.db, this.orgId)).requireCleanScan) {
      let scan = versionDoc.metadata.piiScan;
      if (!scan) {
        scan = scanSamples(versionDoc.samples);
        await this.datasetRepo.setVersionPiiScan(benchmark.datasetId, versionDoc._id, scan);
      }
      if (!piiScanIsSettled(scan)) {
        log.warn({ datasetVersion: benchmark.datasetVersion }, "run refused: open PII findings");
        throw new BenchmarkInvalidStateError(
          benchmark.status,
          "run",
          `This dataset version holds personal data (${describePiiTotals(scan.totals)}), and your organization requires a clean scan before benchmarks. Mask it, exclude the affected cases, or acknowledge the findings on the dataset first.`,
        );
      }
    }
    const samples = limitCases(versionDoc?.samples ?? [], benchmark.config.caseLimit).map(presentSample);
    const promptSnapshot =
      benchmark.promptSnapshot ??
      (benchmark.kind === "run" ? null : await this.resolvePromptSnapshot(benchmark, benchmark.runTrigger));
    if (promptSnapshot) {
      this.assertPromptFitsSamples(promptSnapshot, samples, benchmark.status);
      if (!benchmark.promptSnapshot) await this.repo.setPromptSnapshot(benchmark._id, promptSnapshot);
    }
    const { fieldSchema, criteria } = await this.datasetScoringForRun(
      benchmark.datasetId,
      benchmark.config.metrics,
      samples,
      benchmark.status,
    );
    await this.checkCaseFiles(samples, benchmark.modelIds, benchmark.status);
    const dispatchedMetrics = metricsForDispatch(benchmark.config.metrics, samples);
    if (dispatchedMetrics.length < benchmark.config.metrics.length) {
      log.info({
        skippedMetrics: benchmark.config.metrics.filter((metric) => !dispatchedMetrics.includes(metric)),
      }, "skipped benchmark metrics unavailable for dataset");
    }
    if (dispatchedMetrics.some(metricUsesJudge) && !benchmark.config.judge?.modelId) {
      throw new BenchmarkInvalidStateError(
        benchmark.status,
        "run",
        "Select a judge model before running metrics that use an LLM judge.",
      );
    }
    const modelCount = benchmark.modelIds.length;
    const sampleCount = samples.length;
    const creditCost = await this.estimateCreditCostForBenchmark(benchmark);

    const totalWork =
      modelCount * sampleCount * benchmark.config.runsPerSample;

    try {
      if (creditCost > 0) {
        const billingRepo = this.billingRepoForOrganization(benchmark.organizationId);
        await this.deductRunCredits(
          billingRepo,
          benchmark,
          creditCost,
          sampleCount,
          ctx.actorId,
        );
      }

      const models = await this.loadModels(benchmark.modelIds);
      if (models.length === 0) {
        log.error(
          { modelIds: benchmark.modelIds.map((id) => id.toString()) },
          "no models resolved for benchmark",
        );
        throw new Error(
          "No models found for this benchmark. Check that selected models still exist in the registry.",
        );
      }

      const credentialsByProviderId = await credentialsByCatalogProviderId(
        this.db,
        models.map((model) => model.providerId),
      );
      const billingRoutes = [...credentialsByProviderId.entries()].map(([providerId, creds]) => ({
        providerId,
        billingProvider: creds?.adapter ?? "unknown",
        ...(creds?.connectionId ? { connectionId: creds.connectionId } : {}),
      }));
      const providersById = await this.loadProviders(models);
      const mock = inference.mode === "mock";
      const runner: RunModelRunner = mock ? "mock" : "live";
      const modelSnapshots = models.map((model) => {
        const provider = providersById.get(model.providerId.toString());
        return {
          modelId: model._id.toString(),
          requestedInferenceId: provider ? resolveInferenceId(model, provider) : null,
          displayName: model.displayName,
          providerSlug: provider?.slug ?? null,
          runner,
        };
      });
      await this.repo.setRunBilling(benchmark._id, billingRoutes, ctx.actorId, modelSnapshots);
      benchmark.billingRoutes = billingRoutes;
      benchmark.spendActorId = ctx.actorId;
      benchmark.modelSnapshots = [...modelSnapshots];
      const judgeModelId = benchmark.config.judge?.modelId;
      const judgeModel = judgeModelId ? await this.loadJudgeModel(judgeModelId) : null;
      if (dispatchedMetrics.some(metricUsesJudge) && !judgeModel) {
        throw new Error("Judge model was not found in the registry.");
      }
      if (judgeModel) {
        const judgeProvider = (await this.loadProviders([judgeModel])).get(judgeModel.providerId.toString());
        benchmark.judgeSnapshot = {
          modelId: judgeModel._id.toString(),
          displayName: judgeModel.displayName,
          promptTemplateId: benchmark.config.judge?.promptTemplateId ?? JUDGE_PROMPT_TEMPLATE_ID,
          temperature: benchmark.config.judge?.temperature ?? 0,
        };
        await this.repo.setJudgeSnapshot(benchmark._id, benchmark.judgeSnapshot);
      }
      if (!benchmark.promptSnapshot && promptSnapshot) benchmark.promptSnapshot = promptSnapshot;

      // The job holds ids only: the worker reads the rest, and resolves keys per call.
      const payload: BenchmarkRunJobPayload = {
        organizationId: this.orgId.toString(),
        benchmarkId: benchmarkId.toString(),
        mock,
      };
      const details = { creditCost, totalWork, mock };
      const job = await this.jobs.enqueue({
        type: BENCHMARK_RUN_JOB,
        payload,
        activeKey: benchmarkRunActiveKey(benchmarkId.toString()),
        logFields: { workflow: "benchmark", ...benchmarkLogIds(benchmark), ...details },
      });
      log.info({ jobId: job._id.toHexString(), ...details }, "benchmark queued");
    } catch (err) {
      if (creditCost > 0) {
        try {
          await this.refundCreditsIfNeeded(benchmarkId, benchmark);
          log.info({ creditCost }, "credits refunded after benchmark failure");
        } catch (refundErr) {
          log.error({ err: refundErr }, "credit refund failed");
        }
      }
      await this.recordSubmitFailure(benchmarkId, err, log);
      throw err;
    }

    const queued = await this.repo.updateStatus(benchmarkId, "queued", {
      progress: { completed: 0, total: totalWork },
    });


    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.run",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { status: "queued" },
        after: { status: "queued", submitted: true },
        headers: ctx.headers,
      }),
    );

    return queued ?? benchmark;
  }

  /**
   * A queued or running benchmark whose job ended without recording it (its worker died before
   * the end hook ran): record the job's outcome now. The worker writes progress and results
   * itself, so a benchmark with an active job is returned as it is.
   */
  async reconcileWithJob(benchmarkId: ObjectId): Promise<BenchmarkDocument | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) throw new BenchmarkNotFoundError(benchmarkId.toString());
    if (benchmark.status !== "queued" && benchmark.status !== "running") return benchmark;
    if (await this.jobs.getActiveByKey(benchmarkRunActiveKey(benchmarkId.toString()))) return benchmark;
    // None means the run is not queued yet; a completed job wrote its results before finishing.
    const last = await this.jobs.latest(BENCHMARK_RUN_JOB, { "payload.benchmarkId": benchmarkId.toString() });
    if (last?.status === "failed") return this.recordRunFailure(benchmarkId, last.lastError ?? "benchmark job failed");
    if (last?.status === "cancelled") return this.recordRunCancelled(benchmarkId);
    return benchmark;
  }

  /** What the worker runs, read fresh from the benchmark. Null when the run is no longer waiting for it. */
  async buildRunInput(benchmarkId: ObjectId): Promise<BenchmarkRunInput | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark || (benchmark.status !== "queued" && benchmark.status !== "running")) return null;
    if (!benchmark.datasetId || benchmark.datasetVersion == null || !benchmark.config) {
      throw new BenchmarkInvalidStateError(benchmark.status, "run");
    }
    const version = await this.datasetRepo.getVersionByNumber(benchmark.datasetId, benchmark.datasetVersion);
    const samples = limitCases(version?.samples ?? [], benchmark.config.caseLimit).map(presentSample);
    const { fieldSchema, criteria } = await this.datasetScoringForRun(
      benchmark.datasetId,
      benchmark.config.metrics,
      samples,
      benchmark.status,
    );
    const models = await this.loadModels(benchmark.modelIds);
    if (models.length === 0) {
      throw new Error("No models found for this benchmark. Check that selected models still exist in the registry.");
    }
    const judgeModelId = benchmark.config.judge?.modelId;
    const judgeModel = judgeModelId ? await this.loadJudgeModel(judgeModelId) : null;
    const allModels = judgeModel ? [...models, judgeModel] : models;
    const credentials = await credentialsByCatalogProviderId(this.db, allModels.map((model) => model.providerId));
    return benchmarkRunInput({
      benchmark,
      samples,
      metrics: metricsForDispatch(benchmark.config.metrics, samples),
      models,
      providersById: await this.loadProviders(allModels),
      adapterByProviderId: new Map([...credentials].map(([providerId, creds]) => [providerId, creds?.adapter])),
      judgeModel,
      prompt: benchmark.promptSnapshot ?? null,
      hostRouting: await hostRoutingFor(this.db, this.orgId, {
        by: "catalogModelId",
        ids: allModels.map((model) => model._id.toString()),
      }),
      fieldSchema,
      criteria,
    });
  }

  /** Units done so far, written by the worker. Moves a queued run to running. */
  async recordRunProgress(benchmarkId: ObjectId, completed: number, total: number): Promise<void> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark || (benchmark.status !== "queued" && benchmark.status !== "running")) return;
    await this.repo.updateStatus(benchmarkId, "running", {
      startedAt: benchmark.startedAt ?? new Date(),
      progress: { completed, total },
    });
    if (benchmark.status === "queued") {
      await new WebhookService(this.db, this.orgId).publish(
        "benchmark.running",
        { benchmarkId: benchmarkId.toString(), progress: { completed, total } },
        { idempotencyKey: `benchmark:${benchmarkId}:running` },
      );
    }
  }

  /** The worker's scored units and trace. Ignored for a run cancelled or failed meanwhile. */
  async recordRunResults(
    benchmarkId: ObjectId,
    rows: BenchmarkResultRow[],
    trace: BenchmarkTraceEvent[],
  ): Promise<BenchmarkDocument | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) return null;
    if (benchmark.status !== "queued" && benchmark.status !== "running") return benchmark;
    if (await this.repo.hasResults(benchmarkId)) return benchmark;
    try {
      if (trace.length > 0) await this.repo.saveTraceEvents(benchmarkId, trace);
      return await this.persistRunResults(benchmark, rows);
    } catch (err) {
      // The units ran but could not be stored: fail the run here, with its own code.
      const log = benchmarkTrace("service.recordRunResults", {
        orgId: this.orgId.toString(),
        ...benchmarkLogIds(benchmark),
      });
      const raw = err instanceof Error ? err.message : String(err);
      const updated = await this.failBenchmark(benchmarkId, raw, { completedAt: new Date() }, log, "result_persist");
      await this.refundCreditsIfNeeded(benchmarkId, benchmark);
      return updated ?? benchmark;
    }
  }

  /** The run failed in the worker: record why and give the credits back. */
  async recordRunFailure(benchmarkId: ObjectId, error: string | undefined): Promise<BenchmarkDocument | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark || (benchmark.status !== "queued" && benchmark.status !== "running")) return benchmark;
    const log = benchmarkTrace("service.recordRunFailure", {
      orgId: this.orgId.toString(),
      ...benchmarkLogIds(benchmark),
    });
    const updated = await this.failBenchmark(benchmarkId, error, { completedAt: new Date() }, log, "worker");
    await this.refundCreditsIfNeeded(benchmarkId, benchmark);
    return updated ?? benchmark;
  }

  /** The job was cancelled: settle the run as cancelled, once, and give the credits back. */
  async recordRunCancelled(benchmarkId: ObjectId): Promise<BenchmarkDocument | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark || (benchmark.status !== "queued" && benchmark.status !== "running")) return benchmark;
    const updated = await this.repo.updateStatus(benchmarkId, "cancelled", { completedAt: new Date() });
    await this.refundCreditsIfNeeded(benchmarkId, benchmark);
    return updated ?? benchmark;
  }

  async getBenchmark(
    benchmarkId: ObjectId,
    ctx?: BenchmarkContext,
  ): Promise<BenchmarkDocument | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) return null;
    if (
      benchmark.status === "queued" ||
      benchmark.status === "running"
    ) {
      return this.reconcileWithJob(benchmarkId);
    }
    if (benchmark.status === "failed") {
      return this.withFailureMessage(benchmark);
    }
    return benchmark;
  }

  /**
   * Returns estimated credit cost for a benchmark (for UI / Flow 2.2).
   * Based on models × samples.
   */
  async getEstimatedCreditCost(
    benchmarkId: ObjectId,
    /** Whose monthly limit counts, besides the project's. */
    userId?: ObjectId,
  ): Promise<{
    estimatedCredits: number;
    economics: ReturnType<typeof platformCredits>;
    modelCount: number;
    sampleCount: number;
    creditBalance: number;
    sufficient: boolean;
    outcomes: ReturnType<typeof formatCreditOutcomes>;
  }> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    if (!benchmark.datasetId || benchmark.datasetVersion == null || !benchmark.config) {
      throw new BenchmarkInvalidStateError(benchmark.status, "run");
    }

    const versionDoc = await this.datasetRepo.getVersionByNumber(
      benchmark.datasetId,
      benchmark.datasetVersion,
    );
    const sampleCount = casesToRun(versionDoc?.samples?.length ?? 0, benchmark.config.caseLimit);
    const modelCount = benchmark.modelIds.length;
    const estimatedCredits = await this.estimateCreditCostForBenchmark(benchmark);
    const { balance: creditBalance, available } = await spendableCredits(this.db, benchmark.organizationId, {
      userId,
      projectId: benchmark.projectId,
    });
    const outcomes = formatCreditOutcomes(estimatedCredits, {
      samplesPerRun: sampleCount,
      modelsPerRun: modelCount,
    });
    return {
      estimatedCredits,
      economics: platformCredits(estimatedCredits),
      modelCount,
      sampleCount,
      creditBalance,
      sufficient: available >= estimatedCredits,
      outcomes,
    };
  }

  async getBenchmarkReport(
    benchmarkId: ObjectId,
    ctx?: BenchmarkContext,
  ): Promise<{
    benchmark: BenchmarkDocument;
    results: BenchmarkResultDocument[];
    total: number;
  }> {
    const benchmark = await this.getBenchmark(benchmarkId, ctx);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    const { results, total } = await this.repo.getResults(benchmarkId, 0, 500);

    return { benchmark, results, total };
  }

  async getResults(
    benchmarkId: ObjectId,
    skip = 0,
    limit = 100,
    filtersOrCtx: BenchmarkResultFilters | BenchmarkContext = {},
    ctx?: BenchmarkContext,
  ): Promise<{
    results: BenchmarkResultDocument[];
    total: number;
  }> {
    const filters = "actorId" in filtersOrCtx ? {} : filtersOrCtx;
    const callbackContext = "actorId" in filtersOrCtx ? filtersOrCtx : ctx;
    const benchmark = await this.getBenchmark(benchmarkId, callbackContext);
    if (!benchmark) throw new BenchmarkNotFoundError(benchmarkId.toString());
    const page = await this.repo.getResults(benchmarkId, skip, limit, filters);
    return {
      ...page,
      results: this.redactResults(page.results, benchmark.dataPolicy),
    };
  }

  async getTraceEvents(
    benchmarkId: ObjectId,
    skip = 0,
    limit = 100,
    filters: BenchmarkTraceFilters = {},
  ): Promise<{ traces: BenchmarkTraceDocument[]; total: number }> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) throw new BenchmarkNotFoundError(benchmarkId.toString());
    return this.repo.getTraceEvents(benchmarkId, skip, limit, filters);
  }

  async getRecommendations(
    benchmarkId: ObjectId,
  ): Promise<BenchmarkDocument["recommendations"] | null> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    return benchmark.recommendations ?? null;
  }

  async selectRecommendation(
    benchmarkId: ObjectId,
    tier: RecommendationTier,
    selectionReason: string | undefined,
    ctx: BenchmarkContext,
    skipGuardrail = false,
    guardrailOverrideReason?: string,
  ): Promise<BenchmarkDocument> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    if (benchmark.status !== "completed") {
      throw new BenchmarkInvalidStateError(benchmark.status, "select recommendation");
    }
    const recommendation = benchmark.recommendations?.recommendations.find(
      (entry) => entry.tier === tier,
    );
    if (!recommendation) {
      throw new Error(`Recommendation tier "${tier}" is not available`);
    }
    if (!skipGuardrail) {
      await new CostGuardrailService(this.db, this.orgId).enforceSelection({
        teamId: benchmark.teamId?.toString(),
        projectId: benchmark.projectId?.toString(),
        selectionType: "recommendation",
        resourceId: benchmarkId,
        modelId: recommendation.modelId,
        costs: recommendation,
        overrideReason: guardrailOverrideReason,
        ctx,
      });
    }

    const updated = await this.repo.selectRecommendation(
      benchmarkId,
      tier,
      ctx.actorId,
      selectionReason,
      guardrailOverrideReason,
    );
    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "recommendation.select",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: {
          selectedTier: benchmark.recommendations?.selectedTier,
        },
        after: { selectedTier: tier, selectionReason, guardrailOverrideReason },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async updateBenchmark(
    benchmarkId: ObjectId,
    input: UpdateBenchmarkInput,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const before = await this.repo.findById(benchmarkId);
    if (!before) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    if (input.scenarioId !== undefined && input.scenarioId !== before.scenarioId) {
      // The scenario picks metrics and the dataset, so it is fixed once the benchmark leaves draft.
      if (before.status !== "draft") throw new BenchmarkInvalidStateError(before.status, "change scenario");
      await this.scenarioService.getScenario(input.scenarioId);
    }
    const candidateIds = input.shortlistedModelIds ?? input.modelIds;
    if (candidateIds?.length) await this.validateModelsExist(candidateIds);
    if (input.promptChoice !== undefined) {
      input.promptChoice = await this.checkPromptChoice(before.projectId, input.promptChoice);
    }
    if (input.datasetId) {
      const dataset = await this.datasetRepo.findById(new ObjectId(input.datasetId));
      if (!dataset) throw new DatasetNotFoundError(input.datasetId);
      if (!before.projectId || !dataset.projectId.equals(before.projectId)) {
        throw new DatasetNotInProjectError();
      }
    }

    const updated = await this.repo.update(benchmarkId, input);
    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.update",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async copyBenchmark(
    benchmarkId: ObjectId,
    projectId: ObjectId,
    teamId: ObjectId,
    runId: ObjectId | undefined,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const definition = await this.requireDefinition(benchmarkId);
    if (!definition.projectId?.equals(projectId) || !definition.teamId?.equals(teamId)) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    let source = definition;
    const copiedFrom: NonNullable<BenchmarkDocument["copiedFrom"]> = {
      benchmarkId: benchmarkId.toString(),
      name: definition.name,
    };
    if (runId) {
      const runs = await this.repo.findRunsForDefinition(benchmarkId);
      const index = runs.findIndex((run) => run.kind === "run" && run._id.equals(runId));
      const run = runs[index];
      if (!run || !run.teamId?.equals(teamId)) {
        throw new BenchmarkNotFoundError(runId.toString());
      }
      source = run;
      copiedFrom.runId = runId.toString();
      copiedFrom.runNumber = runs.length - index;
    }

    const draft = await this.repo.createCopyDraft(definition, source, copiedFrom, ctx.actorId);
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.create",
        resourceType: "benchmark",
        resourceId: draft._id,
        after: { name: draft.name, status: draft.status, copiedFrom },
        headers: ctx.headers,
      }),
    );
    return draft;
  }

  async archiveBenchmark(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const before = await this.requireDefinition(benchmarkId);
    if (before.status === "archived") return before;
    if (before.status !== "draft" && before.status !== "active") {
      throw new BenchmarkInvalidStateError(before.status, "archive");
    }

    const updated = await this.repo.archiveDefinition(benchmarkId, before.status);
    if (!updated) throw new BenchmarkNotFoundError(benchmarkId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.archive",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { status: before.status },
        after: { status: updated.status },
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  async restoreBenchmark(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const before = await this.requireDefinition(benchmarkId);
    if (before.status !== "archived") {
      throw new BenchmarkInvalidStateError(before.status, "restore");
    }
    const status =
      before.statusBeforeArchive === "draft" || before.statusBeforeArchive === "active"
        ? before.statusBeforeArchive
        : before.datasetId
          ? "active"
          : "draft";
    const updated = await this.repo.restoreDefinition(benchmarkId, status);
    if (!updated) throw new BenchmarkNotFoundError(benchmarkId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.restore",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { status: before.status },
        after: { status: updated.status },
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  /**
   * Permanently remove a benchmark that has never been run.
   * A draft that already has a run must be deleted, not discarded.
   */
  async discardDraftBenchmark(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<void> {
    const definition = await this.requireDefinition(benchmarkId);
    if (definition.status !== "draft") {
      throw new BenchmarkInvalidStateError(definition.status, "discard");
    }
    const runs = await this.repo.findRunsForDefinition(benchmarkId);
    if (runs.some((run) => !run._id.equals(benchmarkId))) {
      throw new BenchmarkInvalidStateError(
        definition.status,
        "discard",
        "This benchmark has already been run.",
      );
    }

    const deleted = await this.repo.deleteDefinitionCascade(benchmarkId);
    if (!deleted) throw new BenchmarkNotFoundError(benchmarkId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.discard",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: {
          name: definition.name,
          status: definition.status,
        },
        after: null,
        headers: ctx.headers,
      }),
    );
  }

  async deleteBenchmark(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<void> {
    const definition = await this.requireDefinition(benchmarkId);
    const runs = await this.repo.findRunsForDefinition(benchmarkId);
    for (const run of runs) {
      if (run._id.equals(benchmarkId)) continue;
      if (run.status === "queued" || run.status === "running") {
        await this.cancelBenchmark(run._id, ctx);
      }
    }

    const deleted = await this.repo.deleteDefinitionCascade(benchmarkId);
    if (!deleted) throw new BenchmarkNotFoundError(benchmarkId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.delete",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: {
          name: definition.name,
          status: definition.status,
          runCount: runs.filter((run) => !run._id.equals(benchmarkId)).length,
        },
        after: null,
        headers: ctx.headers,
      }),
    );
  }

  private async requireDefinition(benchmarkId: ObjectId): Promise<BenchmarkDocument> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) throw new BenchmarkNotFoundError(benchmarkId.toString());
    if (!isBenchmarkDefinition(benchmark)) {
      throw new BenchmarkInvalidStateError(benchmark.status, "manage definition");
    }
    return benchmark;
  }

  /**
   * Submit a recommendation tier as the proposed approved model. It is not promoted
   * (no `approved model`, no drift watch) until it is approved via `reviewRecommendation`, or at
   * once, with a reason, when the organization doesn't require approvals. Cost guardrails run here, at proposal time.
   */
  async submitRecommendation(
    benchmarkId: ObjectId,
    input: {
      tier: RecommendationTier;
      reason?: string;
      guardrailOverrideReason?: string;
    },
    ctx: BenchmarkContext,
  ): Promise<{ benchmark: BenchmarkDocument; proposal: BenchmarkRecommendation }> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    if (benchmark.status !== "completed") {
      throw new BenchmarkApproveModelError(
        `Benchmark must be completed (current status: ${benchmark.status})`,
      );
    }

    const tierRec = benchmark.recommendations?.recommendations.find(
      (r) => r.tier === input.tier,
    );
    if (!tierRec) {
      throw new BenchmarkApproveModelError(
        `Recommendation tier "${input.tier}" is not available for this benchmark`,
      );
    }

    if (!input.reason?.trim() && !(await getApprovalSettings(this.db, this.orgId)).requireApproval) {
      throw new BenchmarkApproveModelError("Write why you chose this model.");
    }

    await new CostGuardrailService(this.db, this.orgId).enforceSelection({
      teamId: benchmark.teamId?.toString(),
      projectId: benchmark.projectId?.toString(),
      selectionType: "approval",
      resourceId: benchmarkId,
      modelId: tierRec.modelId,
      costs: tierRec,
      overrideReason: input.guardrailOverrideReason,
      ctx,
    });

    // The decision records the cost under the plan it was submitted with, not the run's.
    const projection = await new WorkloadProfileService(this.db, this.orgId).projectModel({
      teamId: benchmark.teamId?.toString(),
      projectId: benchmark.projectId?.toString(),
      modelId: tierRec.modelId,
    });
    if (projection) {
      await this.repo.setRecommendationProjection(benchmarkId, tierRec.modelId, projectionFields(projection));
    }

    try {
      await this.selectRecommendation(
        benchmarkId,
        input.tier,
        input.reason,
        ctx,
        true,
        input.guardrailOverrideReason,
      );
    } catch (err) {
      if (err instanceof BenchmarkInvalidStateError) {
        throw new BenchmarkApproveModelError(err.message);
      }
      throw err;
    }

    const proposal: BenchmarkRecommendation = {
      modelId: tierRec.modelId,
      tier: input.tier,
      status: "proposed",
      proposedAt: new Date(),
      proposedBy: ctx.actorId,
      ...(input.reason ? { reason: input.reason } : {}),
    };
    proposal.history = withEvent(undefined, { status: "proposed", actorId: ctx.actorId, at: proposal.proposedAt, note: input.reason });

    const updated = await this.repo.setRecommendation(benchmarkId, proposal);
    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.recommendation.submit",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { recommendation: benchmark.recommendation },
        after: { recommendation: proposal },
        headers: ctx.headers,
      }),
    );

    const auto = await this.approveOnSubmitIfAllowed(updated, proposal, ctx);
    if (auto) return { benchmark: auto, proposal: auto.recommendation ?? proposal };
    await this.publishDecisionEvent(benchmark, "proposed", proposal, tierRec.modelName);

    return { benchmark: updated, proposal };
  }

  /**
   * Approve, reject or send back the pending proposal. Approval promotes it to `approved model`
   * (also on the parent definition). The route checks `benchmark.approve`; the org's approval
   * settings decide whether the proposer may review or finalize their own, and who else may.
   */
  async reviewRecommendation(
    benchmarkId: ObjectId,
    input: { decision: "approve" | "reject" | "request_changes"; note?: string },
    ctx: BenchmarkContext,
  ): Promise<{
    benchmark: BenchmarkDocument;
    suggestLinkCanonicalDataset: boolean;
    linkCanonicalDatasetHint?: { datasetId: string; datasetVersion: number };
  }> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    const pending = benchmark.recommendation;
    if (!pending || pending.status !== "proposed") {
      throw new BenchmarkRecommendationReviewError(
        "There is no model decision waiting for approval on this benchmark.",
        "NO_PENDING_PROPOSAL",
      );
    }
    const settings = await getApprovalSettings(this.db, this.orgId);
    const finalizing = input.decision === "approve" && proposerMayFinalize(settings, pending, ctx.actorId);
    if (finalizing && !pending.reason?.trim() && !input.note?.trim()) {
      throw new BenchmarkRecommendationReviewError("Write why you chose this model.", "INVALID_STATE");
    }
    if (!finalizing && !settingsAllowApprover(settings, ctx.actorId)) {
      throw new BenchmarkRecommendationReviewError(
        "Only the approvers your organization named can review model decisions.",
        "NOT_APPROVER",
      );
    }
    if (!finalizing && pending.proposedBy.equals(ctx.actorId) && !settings.allowSelfApproval) {
      throw new BenchmarkRecommendationReviewError(
        "You proposed this model, so someone else must approve or reject it.",
        "SELF_APPROVAL",
      );
    }
    if (input.decision !== "approve" && !input.note?.trim()) {
      throw new BenchmarkRecommendationReviewError(
        input.decision === "reject"
          ? "Add a note explaining why the decision was rejected."
          : "Add a note saying what should change.",
        "INVALID_STATE",
      );
    }

    const now = new Date();
    const status = ({ approve: "approved", reject: "rejected", request_changes: "changes_requested" } as const)[input.decision];
    const reviewed: BenchmarkRecommendation = {
      ...pending,
      status,
      reviewedAt: now,
      reviewedBy: ctx.actorId,
      ...(input.note ? { reviewNote: input.note } : {}),
      history: withEvent(pending, { status, actorId: ctx.actorId, at: now, note: input.note }),
    };
    if (!input.note) delete reviewed.reviewNote;

    let updated = await this.repo.setRecommendation(benchmarkId, reviewed);
    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    const hadCanonical = Boolean(benchmark.canonicalDataset);
    const approved = input.decision === "approve";
    if (approved) {
      updated = await this.promoteApproved(benchmark, pending, now, ctx);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: ({
          approve: "benchmark.recommendation.approve",
          reject: "benchmark.recommendation.reject",
          request_changes: "benchmark.recommendation.request_changes",
        } as const)[input.decision],
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { recommendation: pending },
        after: {
          recommendation: reviewed,
          ...(approved ? { approvedModel: updated.approvedModel } : {}),
          ...(pending.proposedBy.equals(ctx.actorId) ? { selfApproved: true } : {}),
        },
        headers: ctx.headers,
      }),
    );

    await this.publishDecisionEvent(benchmark, status, reviewed, this.modelNameFor(benchmark, pending));

    return {
      benchmark: updated,
      suggestLinkCanonicalDataset: approved && !hadCanonical,
      linkCanonicalDatasetHint:
        !approved || hadCanonical || !benchmark.datasetId
          ? undefined
          : {
              datasetId: benchmark.datasetId.toString(),
              datasetVersion: benchmark.datasetVersion ?? 1,
            },
    };
  }

  /**
   * The proposer answers a "changes requested" review: updates the reason (and, for a decision
   * without a benchmark, the written case for skipping it) and sends it back to the approvers.
   */
  async resubmitRecommendation(
    benchmarkId: ObjectId,
    input: { reason: string },
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const { benchmark, pending } = await this.ownPendingDecision(benchmarkId, ["changes_requested"], ctx);
    const reason = input.reason.trim().slice(0, 2000);
    if (!reason) {
      throw new BenchmarkRecommendationReviewError("Say what changed before resubmitting.", "INVALID_STATE");
    }
    const now = new Date();
    const resubmitted: BenchmarkRecommendation = {
      ...pending,
      status: "proposed",
      reason,
      ...(pending.withoutBenchmark
        ? { withoutBenchmark: { ...pending.withoutBenchmark, reason: checkNoBenchmarkReason(reason) } }
        : {}),
      history: withEvent(pending, { status: "proposed", actorId: ctx.actorId, at: now, note: reason }),
    };
    delete resubmitted.reviewedAt;
    delete resubmitted.reviewedBy;
    delete resubmitted.reviewNote;
    const updated = await this.repo.setRecommendation(benchmarkId, resubmitted);
    if (!updated) throw new BenchmarkNotFoundError(benchmarkId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.recommendation.resubmit",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { recommendation: pending },
        after: { recommendation: resubmitted },
        headers: ctx.headers,
      }),
    );
    const auto = await this.approveOnSubmitIfAllowed(updated, resubmitted, ctx);
    if (auto) return auto;
    await this.publishDecisionEvent(benchmark, "proposed", resubmitted, this.modelNameFor(benchmark, pending));
    return updated;
  }

  /** The proposer takes back a decision that hasn't been approved or rejected yet. */
  async withdrawRecommendation(
    benchmarkId: ObjectId,
    input: { note?: string },
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const { benchmark, pending } = await this.ownPendingDecision(benchmarkId, ["proposed", "changes_requested"], ctx);
    const note = input.note?.trim().slice(0, 2000) || undefined;
    const now = new Date();
    const withdrawn: BenchmarkRecommendation = {
      ...pending,
      status: "withdrawn",
      history: withEvent(pending, { status: "withdrawn", actorId: ctx.actorId, at: now, note }),
    };
    const updated = await this.repo.setRecommendation(benchmarkId, withdrawn);
    if (!updated) throw new BenchmarkNotFoundError(benchmarkId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.recommendation.withdraw",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { recommendation: pending },
        after: { recommendation: withdrawn },
        headers: ctx.headers,
      }),
    );
    await this.publishDecisionEvent(benchmark, "withdrawn", withdrawn, this.modelNameFor(benchmark, pending));
    return updated;
  }

  private async ownPendingDecision(
    benchmarkId: ObjectId,
    allowed: BenchmarkRecommendation["status"][],
    ctx: BenchmarkContext,
  ): Promise<{ benchmark: BenchmarkDocument; pending: BenchmarkRecommendation }> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) throw new BenchmarkNotFoundError(benchmarkId.toString());
    const pending = benchmark.recommendation;
    if (!pending || !allowed.includes(pending.status)) {
      throw new BenchmarkRecommendationReviewError(
        pending ? `This decision is ${pending.status.replace("_", " ")}, so it can't be changed that way.` : "There is no model decision on this benchmark.",
        pending ? "INVALID_STATE" : "NO_PENDING_PROPOSAL",
      );
    }
    if (!pending.proposedBy.equals(ctx.actorId)) {
      throw new BenchmarkRecommendationReviewError("Only the person who proposed this decision can do that.", "NOT_PROPOSER");
    }
    return { benchmark, pending };
  }

  /** Writes the approved model (and its definition's) from an approved proposal. */
  private async promoteApproved(
    benchmark: BenchmarkDocument,
    proposal: BenchmarkRecommendation,
    now: Date,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const approverId = ctx.actorId;
    const selection: BenchmarkApprovedModel = {
      modelId: proposal.modelId,
      tier: proposal.tier,
      acceptedAt: proposal.proposedAt,
      acceptedBy: proposal.proposedBy,
      approvedAt: now,
      approvedBy: approverId,
      ...(proposal.withoutBenchmark ? { withoutBenchmark: proposal.withoutBenchmark } : {}),
      ...(benchmark.promptSnapshot
        ? { prompt: { templateId: benchmark.promptSnapshot.templateId, version: benchmark.promptSnapshot.version } }
        : {}),
    };
    const withApprovedModel = await this.repo.setApprovedModel(benchmark._id, selection);
    if (!withApprovedModel) {
      throw new BenchmarkNotFoundError(benchmark._id.toString());
    }
    if (benchmark.kind === "run" && benchmark.definitionId) {
      await this.repo.setApprovedModel(benchmark.definitionId, selection);
    }
    const { replaced, movedWatchTo } = await supersedePreviousApprovals(
      this.db,
      this.orgId,
      withApprovedModel,
      { benchmarkId: benchmark._id.toString(), modelId: proposal.modelId, approvedBy: approverId },
      now,
    );
    for (const previous of replaced) {
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: this.orgId,
          actor: { userId: approverId, type: "user" },
          action: "benchmark.approval.supersede",
          resourceType: "benchmark",
          resourceId: previous._id,
          before: { approvedModel: previous.approvedModel, driftWatch: previous.driftWatch },
          after: {
            supersededBy: { benchmarkId: benchmark._id.toString(), modelId: proposal.modelId },
            scenarioId: benchmark.scenarioId ?? null,
            ...(previous.driftWatch?.enabled && movedWatchTo ? { driftWatchMovedTo: movedWatchTo.toString() } : {}),
          },
          headers: ctx.headers,
        }),
      );
    }
    // The drift watch may have moved onto this record.
    return movedWatchTo?.equals(benchmark._id) ? (await this.repo.findById(benchmark._id)) ?? withApprovedModel : withApprovedModel;
  }

  /** The approvals approving this benchmark's pending decision would replace (same project and scenario). */
  async approvalsReplacedBy(benchmarkId: ObjectId): Promise<BenchmarkDocument[]> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) throw new BenchmarkNotFoundError(benchmarkId.toString());
    return findApprovalsToReplace(this.db, this.orgId, benchmark);
  }

  /**
   * When the organization doesn't require approvals, the proposal is approved straight away and
   * logged as self-approved. Returns null otherwise.
   */
  private async approveOnSubmitIfAllowed(
    benchmark: BenchmarkDocument,
    proposal: BenchmarkRecommendation,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument | null> {
    const settings = await getApprovalSettings(this.db, this.orgId);
    if (settings.requireApproval) return null;
    const now = new Date();
    const note = "Finalized by the person who chose it. This organization doesn't require a separate approval.";
    const approved: BenchmarkRecommendation = {
      ...proposal,
      status: "approved",
      reviewedAt: now,
      reviewedBy: ctx.actorId,
      reviewNote: note,
      history: withEvent(proposal, { status: "approved", actorId: ctx.actorId, at: now, note }),
    };
    if (!(await this.repo.setRecommendation(benchmark._id, approved))) {
      throw new BenchmarkNotFoundError(benchmark._id.toString());
    }
    const updated = await this.promoteApproved(benchmark, proposal, now, ctx);
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.recommendation.approve",
        resourceType: "benchmark",
        resourceId: benchmark._id,
        before: { recommendation: proposal },
        after: { recommendation: approved, approvedModel: updated.approvedModel, selfApproved: true },
        headers: ctx.headers,
      }),
    );
    await this.publishDecisionEvent(benchmark, "approved", approved, this.modelNameFor(benchmark, proposal));
    return updated;
  }

  private modelNameFor(benchmark: BenchmarkDocument, proposal: BenchmarkRecommendation): string | undefined {
    return (
      proposal.withoutBenchmark?.modelName ??
      benchmark.recommendations?.recommendations.find((r) => r.modelId === proposal.modelId)?.modelName
    );
  }

  /**
   * Submits a model for approval without running a benchmark. The model must come from one of
   * this project's Quick Compares, and the proposer must write why no benchmark ran; approvers
   * see that reason in place of results. Approval goes through `reviewRecommendation`, unless the
   * organization doesn't require it.
   */
  async proposeWithoutBenchmark(
    input: {
      projectId: ObjectId;
      quickCompareId: ObjectId;
      inferenceId: string;
      reason: string;
      guardrailOverrideReason?: string;
    },
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const reason = checkNoBenchmarkReason(input.reason);
    const project = await new ProjectRepository(this.db, this.orgId).findById(input.projectId);
    if (!project) throw new DecisionWithoutBenchmarkError("The project was not found.");
    const match = await new QuickCompareRepository(this.db, this.orgId).findById(input.quickCompareId);
    if (!match || !match.projectId.equals(project._id)) {
      throw new DecisionWithoutBenchmarkError("Pick a Quick Compare from this project.");
    }
    const picked = shortlistedModel(match, input.inferenceId.trim());
    const resolved = await new InferenceRegistryService(this.db).resolveCatalogModelIds([input.inferenceId.trim()]);
    const modelId = resolved.byInferenceId[input.inferenceId.trim()];
    if (!modelId) {
      throw new DecisionWithoutBenchmarkError(`${picked.displayName} is no longer in the model catalog.`);
    }
    const teamId = match.teamId ?? project.teamId;
    if (!teamId) throw new DecisionWithoutBenchmarkError("The project has no team to record the decision under.");

    const id = new ObjectId();
    const projection = await new WorkloadProfileService(this.db, this.orgId).projectModel({
      teamId: teamId.toString(),
      projectId: project._id.toString(),
      modelId,
    });
    const costs = projection ? projectionFields(projection) : picked.costs;
    await new CostGuardrailService(this.db, this.orgId).enforceSelection({
      teamId: teamId.toString(),
      projectId: project._id.toString(),
      selectionType: "approval",
      resourceId: id,
      modelId,
      costs,
      overrideReason: input.guardrailOverrideReason,
      ctx,
    });

    // The decision rests on the prompt the Quick Compare actually sent. Edited text isn't a saved
    // version, so it records none.
    const promptSnapshot = match.promptTemplateId && !match.promptTemplateEdited
      ? await this.promptSnapshotFor({
          templateId: match.promptTemplateId.toString(),
          version: match.promptTemplateVersion ?? 1,
        })
      : null;
    const record = decisionRecord({
      id,
      organizationId: this.orgId,
      teamId: new ObjectId(teamId),
      project: { _id: project._id, name: project.name },
      match: { _id: match._id, prompt: match.prompt, context: match.context, scenarioId: match.scenarioId },
      model: { modelId, displayName: picked.displayName, providerSlug: picked.providerSlug, costs },
      reason,
      promptSnapshot,
      guardrailOverrideReason: input.guardrailOverrideReason?.trim() || undefined,
      actorId: ctx.actorId,
      now: new Date(),
    });
    if (record.recommendation) {
      record.recommendation.history = withEvent(undefined, {
        status: "proposed",
        actorId: ctx.actorId,
        at: record.recommendation.proposedAt,
        note: reason,
      });
    }
    await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).insertOne(record);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.recommendation.submit",
        resourceType: "benchmark",
        resourceId: id,
        after: { recommendation: record.recommendation },
        headers: ctx.headers,
      }),
    );
    if (record.recommendation) {
      const auto = await this.approveOnSubmitIfAllowed(record, record.recommendation, ctx);
      if (auto) return auto;
      await this.publishDecisionEvent(record, "proposed", record.recommendation, picked.displayName);
    }
    return record;
  }

  private async publishDecisionEvent(
    benchmark: BenchmarkDocument,
    status: "proposed" | "approved" | "rejected" | "changes_requested" | "withdrawn",
    proposal: BenchmarkRecommendation,
    modelName: string | undefined,
  ): Promise<void> {
    const model = modelName ?? proposal.modelId;
    const noBenchmark = benchmark.kind === "decision";
    const target = noBenchmark
      ? `${benchmark.recommendations?.projectName ?? "a project"}, without a benchmark`
      : benchmark.name;
    const copy = {
      proposed: {
        title: "Model decision awaiting approval",
        message: `${model} was proposed for ${target}. Review it to promote it.`,
        severity: "warning" as const,
      },
      approved: {
        title: "Model decision approved",
        message: `${model} was approved for ${target}. You can now turn on drift watch.`,
        severity: "info" as const,
      },
      rejected: {
        title: "Model decision rejected",
        message: `${model} was rejected for ${target}.`,
        severity: "warning" as const,
      },
      changes_requested: {
        title: "Changes requested on a model decision",
        message: `An approver asked for changes to ${model} for ${target}. Update it and resubmit.`,
        severity: "warning" as const,
      },
      withdrawn: {
        title: "Model decision withdrawn",
        message: `The proposal of ${model} for ${target} was withdrawn.`,
        severity: "info" as const,
      },
    }[status];
    try {
      // A proposal goes to the approvers (who can't mute it) and the owner, never the proposer;
      // a withdrawal to the same people, mutable. A review outcome goes back to the proposer and
      // the owner, never the reviewer.
      const owner = await projectOwnerFor(this.db, this.orgId, benchmark.projectId);
      const toApprovers = status === "proposed" || status === "withdrawn";
      const approvers = toApprovers
        ? await decisionApprovers(this.db, this.orgId, benchmark.teamId, await getApprovalSettings(this.db, this.orgId))
        : [];
      const recipients = toApprovers
        ? uniqueIds([...approvers, ...owner], [proposal.proposedBy])
        : uniqueIds([proposal.proposedBy, ...owner], [proposal.reviewedBy]);
      const changedAt = proposal.history?.at(-1)?.at ?? proposal.reviewedAt ?? proposal.proposedAt;
      await new NotificationService(this.db, this.orgId).publish({
        eventType: `benchmark.decision.${status}`,
        ...copy,
        recipients,
        mandatoryRecipients: status === "proposed" ? uniqueIds(approvers, [proposal.proposedBy]) : [],
        href: benchmark.projectId
          ? `/app/projects/${benchmark.projectId}/benchmark/${benchmark._id}`
          : `/app/benchmarks/${benchmark._id}`,
        data: {
          benchmarkId: benchmark._id.toString(),
          projectId: benchmark.projectId?.toString(),
          modelId: proposal.modelId,
          tier: proposal.tier,
          status,
        },
        webhookIdempotencyKey: `benchmark:${benchmark._id}:decision:${status}:${changedAt.getTime()}`,
      });
    } catch {
      // Notifications are best-effort; the decision itself is already saved and audited.
    }
  }

  async linkCanonicalDataset(
    benchmarkId: ObjectId,
    input: { datasetId: string; datasetVersion: number } | null,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const before = await this.repo.findById(benchmarkId);
    if (!before) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    if (input === null) {
      const updated = await this.repo.setCanonicalDataset(benchmarkId, null);
      if (!updated) {
        throw new BenchmarkNotFoundError(benchmarkId.toString());
      }
      return updated;
    }

    const dataset = await this.datasetRepo.findById(new ObjectId(input.datasetId));
    if (!dataset) {
      throw new DatasetNotFoundError(input.datasetId);
    }

    const versionOk = dataset.versions.some(
      (v) => v.version === input.datasetVersion,
    );
    if (!versionOk) {
      throw new BenchmarkApproveModelError(
        `Dataset version ${input.datasetVersion} not found for this dataset`,
      );
    }

    if (!before.projectId || !dataset.projectId.equals(before.projectId)) {
      throw new DatasetNotInProjectError();
    }

    const link: BenchmarkCanonicalDatasetLink = {
      datasetId: dataset._id,
      datasetVersion: input.datasetVersion,
      linkedAt: new Date(),
      linkedBy: ctx.actorId,
    };

    const updated = await this.repo.setCanonicalDataset(benchmarkId, link);
    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.update",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { canonicalDataset: before.canonicalDataset },
        after: { canonicalDataset: link },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  /** The watch on this record's approved model, which its run or its benchmark may hold. */
  async approvalWatch(benchmark: BenchmarkDocument): Promise<BenchmarkDocument["driftWatch"]> {
    if (benchmark.driftWatch?.enabled || isSupersededApproval(benchmark.approvedModel)) return benchmark.driftWatch;
    const [watching] = await findApprovalWatches(this.db, this.orgId, benchmark);
    return watching?.driftWatch ?? benchmark.driftWatch;
  }

  async setDriftWatch(
    benchmarkId: ObjectId,
    input: {
      enabled: boolean;
      types?: DriftWatchType[];
      functionalRecheck?: boolean;
      maxChallengers?: number;
    },
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const requested = await this.repo.findById(benchmarkId);
    if (!requested) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    // The run and its benchmark share one watch: change the one that is on, never add a second.
    const watching = await findApprovalWatches(this.db, this.orgId, requested);
    const before = watching[0] ?? requested;

    if (input.enabled) {
      if (!before.approvedModel) {
        throw new BenchmarkDriftWatchError(
          "Get the chosen model approved for this benchmark before enabling drift monitoring.",
        );
      }
      if (isSupersededApproval(before.approvedModel)) {
        throw new BenchmarkDriftWatchError(
          "A newer approval for this scenario replaced this model. Watch the current approval instead.",
        );
      }

      const access = await getDriftAccess(this.db, this.orgId);
      if (!access.featureEnabled) {
        throw new BenchmarkDriftWatchError(
          "Drift monitoring is not enabled for this organization.",
        );
      }
      if (!access.creditsSufficient) {
        throw new BenchmarkDriftWatchError(
          "Drift monitoring needs credits. Add credits to your organization balance to enable it.",
        );
      }

      const types =
        input.types && input.types.length > 0
          ? input.types.filter((t) =>
              (DRIFT_WATCH_TYPES as readonly string[]).includes(t),
            )
          : DEFAULT_DRIFT_WATCH_TYPES;

      if (
        input.maxChallengers !== undefined &&
        (!Number.isInteger(input.maxChallengers) ||
          input.maxChallengers < 1 ||
          input.maxChallengers > 10)
      ) {
        throw new BenchmarkDriftWatchError(
          "maxChallengers must be an integer from 1 to 10",
        );
      }

      // A decision made without a benchmark has no dataset to re-run, so only price and catalog alerts apply.
      const functionalRecheck = before.kind === "decision"
        ? false
        : input.functionalRecheck ?? before.driftWatch?.functionalRecheck;
      const maxChallengers =
        input.maxChallengers ?? before.driftWatch?.maxChallengers;
      const config: BenchmarkDriftWatchConfig = {
        enabled: true,
        enabledAt: before.driftWatch?.enabledAt ?? new Date(),
        enabledBy: before.driftWatch?.enabledBy ?? ctx.actorId,
        types,
        ...(functionalRecheck === undefined ? {} : { functionalRecheck }),
        ...(maxChallengers === undefined ? {} : { maxChallengers }),
      };

      const updated = await this.repo.setDriftWatch(before._id, config);
      if (!updated) {
        throw new BenchmarkNotFoundError(benchmarkId.toString());
      }
      await new DriftRepository(this.db, this.orgId).getConfig();
      return updated;
    }

    for (const record of watching) {
      if (!record._id.equals(benchmarkId)) await this.repo.setDriftWatch(record._id, null);
    }
    const updated = await this.repo.setDriftWatch(benchmarkId, null);
    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    return updated;
  }

  async cancelBenchmark(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    if (
      benchmark.status !== "queued" &&
      benchmark.status !== "running"
    ) {
      throw new BenchmarkInvalidStateError(benchmark.status, "cancel");
    }

    // A running job stops at its next model call; its end hook then finds the run settled.
    const job = await this.jobs.getActiveByKey(benchmarkRunActiveKey(benchmarkId.toString()));
    if (job) await this.jobs.requestCancel(job._id);
    const updated = await this.repo.updateStatus(benchmarkId, "cancelled", { completedAt: new Date() });
    await this.refundCreditsIfNeeded(benchmarkId, benchmark);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.cancel",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { status: benchmark.status },
        after: { status: "cancelled" },
        headers: ctx.headers,
      }),
    );

    if (!updated) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    await new WebhookService(this.db, this.orgId).publish(
      "benchmark.cancelled",
      { benchmarkId: benchmarkId.toString() },
      { idempotencyKey: `benchmark:${benchmarkId}:cancelled` },
    );
    return updated;
  }

  /** Resolve a definition document from an id that may be a run or legacy flat eval. */
  async resolveDefinition(
    benchmarkId: ObjectId,
  ): Promise<BenchmarkDocument | null> {
    const doc = await this.repo.findById(benchmarkId);
    if (!doc) return null;
    if (doc.kind === "definition" || (!doc.kind && doc.status === "draft")) {
      return doc;
    }
    if (doc.kind === "run" && doc.definitionId) {
      return this.repo.findById(doc.definitionId);
    }
    if (!doc.kind && doc.status !== "draft") {
      return doc;
    }
    return doc;
  }

  async createRunForDefinition(
    definitionId: ObjectId,
    input: CreateBenchmarkRunInput,
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const definition = await this.repo.findById(definitionId);
    if (!definition) {
      throw new BenchmarkNotFoundError(definitionId.toString());
    }

    const isDefinition = isBenchmarkDefinition(definition);
    if (!isDefinition) {
      throw new BenchmarkInvalidStateError(
        definition.status,
        "create run on non-definition",
      );
    }
    if (definition.status === "archived") {
      throw new BenchmarkInvalidStateError(definition.status, "create run");
    }
    if (input.idempotencyKey) {
      const existing = await this.repo.findRunByIdempotencyKey(
        definitionId,
        input.idempotencyKey,
      );
      if (existing) return existing;
    }

    if (!definition.datasetId || definition.datasetVersion == null) {
      throw new BenchmarkInvalidStateError(definition.status, "run without dataset");
    }

    const modelIds =
      definition.shortlistedModelIds?.length
        ? definition.shortlistedModelIds
        : definition.modelIds.map((id) => id.toString());
    if (modelIds.length === 0) {
      throw new BenchmarkInvalidStateError(definition.status, "run without models");
    }

    const config = input.config ?? definition.defaultConfig;
    if (!config || config.metrics.length === 0) {
      throw new BenchmarkInvalidStateError(definition.status, "run without config");
    }

    await this.validateModelsExist(modelIds);
    await assertModelsMeetProjectCompliance(this.db, this.orgId, definition.projectId, {
      by: "catalogModelId",
      ids: modelIds,
    });
    await this.assertJudgeAllowed(config.judge?.modelId, definition.projectId);
    await this.checkBenchmarkLimit();
    const refused = refusedRunControl(config);
    if (refused) throw new BenchmarkInvalidStateError(definition.status, "run", refused);

    // Resolve the prompt and check the cases this run sends before a run record exists or credits move.
    const promptSnapshot = await this.resolvePromptSnapshot(definition, input.trigger);
    const definitionSamples = limitCases(
      (await this.datasetRepo.getVersionByNumber(definition.datasetId, definition.datasetVersion))?.samples ?? [],
      config.caseLimit,
    ).map(presentSample);
    if (promptSnapshot) {
      this.assertPromptFitsSamples(promptSnapshot, definitionSamples, definition.status);
    }
    await this.datasetScoringForRun(definition.datasetId, config.metrics, definitionSamples, definition.status);
    await this.checkCaseFiles(definitionSamples, definition.modelIds, definition.status);

    const existingRuns = await this.repo.findRunsForDefinition(definitionId);
    const activeRun = existingRuns.find(
      (run) => run.status === "queued" || run.status === "running",
    );
    if (activeRun) {
      throw new BenchmarkInvalidStateError(
        activeRun.status,
        "re-run",
        "A job is already running for this benchmark. Wait for it to finish before starting another.",
      );
    }

    const trigger =
      input.trigger ??
      (existingRuns.length === 0 ? "initial" : "manual_rerun");

    const creditCost = await this.estimateCreditCostForDefinition(
      definition,
      config,
      trigger,
    );
    if (creditCost > 0) {
      const billingRepo = this.billingRepoForOrganization(definition.organizationId);
      const balance = await billingRepo.getBalance();
      if (balance < creditCost) {
        await this.throwInsufficientCredits(
          definition.organizationId,
          balance,
          creditCost,
        );
      }
    }

    const run = await this.repo.createRunFromDefinition(
      definition,
      { ...input, trigger },
      ctx.actorId,
    );
    if (promptSnapshot) {
      await this.repo.setPromptSnapshot(run._id, promptSnapshot);
    }
    await new WebhookService(this.db, this.orgId).publish(
      "benchmark.queued",
      { benchmarkId: run._id.toString(), definitionId: definitionId.toString() },
      { idempotencyKey: `benchmark:${run._id}:queued` },
    );

    if (definition.status === "draft") {
      await this.repo.update(definitionId, {
        defaultConfig: config,
        status: "active",
      });
    } else if (!definition.defaultConfig) {
      await this.repo.update(definitionId, { defaultConfig: config });
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.run.create",
        resourceType: "benchmark_run",
        resourceId: run._id,
        after: {
          definitionId: definitionId.toString(),
          trigger,
          status: run.status,
        },
        headers: ctx.headers,
      }),
    );

    await this.runBenchmark(run._id, ctx);
    const refreshed = await this.repo.findById(run._id);
    return refreshed ?? run;
  }

  async configureGovernance(
    benchmarkId: ObjectId,
    input: { baseline?: BenchmarkBaseline; dataPolicy?: BenchmarkDataPolicy },
    ctx: BenchmarkContext,
  ): Promise<BenchmarkDocument> {
    const definition = await this.requireDefinition(benchmarkId);
    if (input.baseline) {
      if (!input.baseline.approvalReason.trim() || input.baseline.gates.length === 0) {
        throw new Error("Baseline approval reason and at least one metric gate are required");
      }
      for (const gate of input.baseline.gates) {
        if (!gate.metric.trim() || !Number.isFinite(gate.threshold)) {
          throw new Error("Each baseline gate needs a metric and finite threshold");
        }
      }
    }
    if (input.dataPolicy && (!Number.isInteger(input.dataPolicy.retentionDays) || input.dataPolicy.retentionDays < 1)) {
      throw new Error("retentionDays must be a positive integer");
    }
    const updated = await this.repo.setGovernance(benchmarkId, input);
    if (!updated) throw new BenchmarkNotFoundError(benchmarkId.toString());
    await this.auditRepo.log(createAuditEntry({
      organizationId: this.orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "benchmark.governance.configure",
      resourceType: "benchmark",
      resourceId: benchmarkId,
      before: { baseline: definition.baseline, dataPolicy: definition.dataPolicy },
      after: { baseline: updated.baseline, dataPolicy: updated.dataPolicy },
      headers: ctx.headers,
    }));
    return updated;
  }

  async getScheduleView(benchmarkId: ObjectId): Promise<BenchmarkScheduleView> {
    const definition = await this.requireDefinition(benchmarkId);
    const { schedule, defaultConfig } = definition;
    const limit = await getRunLimit(this.db, this.orgId, "benchmark");
    return {
      schedule: schedule
        ? {
            frequency: schedule.frequency,
            since: schedule.since.toISOString(),
            lastRunAt: schedule.lastRunAt?.toISOString() ?? null,
            nextRunAt: nextRunAt(schedule.lastRunAt ?? schedule.since, schedule.frequency, limit.fastest).toISOString(),
            problem: schedule.problem ?? null,
          }
        : null,
      limit,
      creditsPerRun: definition.datasetId && definition.datasetVersion != null && defaultConfig
        ? await this.estimateCreditCostForDefinition(definition, defaultConfig, "scheduled")
        : null,
    };
  }

  /**
   * Turns repeat runs on, changes how often they come, or (null) turns them off. A frequency faster
   * than the run limit is refused. Turning them on counts from now, so off and on again never
   * brings a run forward.
   */
  async setSchedule(benchmarkId: ObjectId, frequency: unknown, ctx: BenchmarkContext): Promise<void> {
    const { schedule: before, status } = await this.requireDefinition(benchmarkId);
    if (frequency === null && !before) return;
    if (frequency !== null && status !== "active") {
      throw new BenchmarkInvalidStateError(
        status,
        "schedule",
        status === "archived"
          ? "Restore this benchmark before scheduling it."
          : "Finish setting up this benchmark before scheduling it.",
      );
    }
    const after = frequency === null
      ? null
      : {
          ...(before ?? { since: new Date() }),
          frequency: requireAllowedFrequency(frequency, await getRunLimit(this.db, this.orgId, "benchmark")),
          setBy: ctx.actorId,
        };
    if (!(await this.repo.setSchedule(benchmarkId, after))) throw new BenchmarkNotFoundError(benchmarkId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.schedule",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        before: { frequency: before?.frequency ?? null },
        after: { frequency: after?.frequency ?? null },
        headers: ctx.headers,
      }),
    );
  }

  async listRunsForDefinition(
    definitionId: ObjectId,
  ): Promise<BenchmarkDocument[]> {
    const definition = await this.repo.findById(definitionId);
    if (!definition) {
      throw new BenchmarkNotFoundError(definitionId.toString());
    }
    const runs = await this.repo.findRunsForDefinition(definitionId);
    return Promise.all(runs.map((run) => this.withFailureMessage(run)));
  }

  async listDefinitionsWithRuns(
    projectId: ObjectId,
    options?: { archived?: boolean },
  ): Promise<Array<{ definition: BenchmarkDocument; runs: BenchmarkDocument[] }>> {
    const definitions = options?.archived
      ? await this.repo.findDefinitionsByProject(projectId, "archived")
      : await this.repo.findDefinitionsByProject(projectId);
    const ids = definitions.map((d) => d._id);
    // Project pages read decisions from this list too, including those made without a benchmark.
    const decisions = await this.repo.findDecisionRecordsByProject(projectId, options?.archived);
    const allRuns = await this.repo.findRunsByDefinitionIds(ids);
    const runsByDef = new Map<string, BenchmarkDocument[]>();
    for (const run of allRuns) {
      const key = run.definitionId!.toString();
      const list = runsByDef.get(key) ?? [];
      list.push(run);
      runsByDef.set(key, list);
    }
    return [
      ...definitions.map((definition) => ({
        definition,
        runs: runsByDef.get(definition._id.toString()) ?? [],
      })),
      ...decisions.map((definition) => ({ definition, runs: [] })),
    ];
  }

  async listDefinitions(
    projectId: ObjectId,
    status?: BenchmarkDocument["status"],
  ): Promise<BenchmarkDocument[]> {
    return this.repo.findDefinitionsByProject(projectId, status);
  }

  async listBenchmarks(
    teamId?: ObjectId,
    status?: BenchmarkDocument["status"],
    projectId?: ObjectId,
    options?: { definitionsOnly?: boolean },
  ): Promise<BenchmarkDocument[]> {
    let rows: BenchmarkDocument[];
    if (projectId && options?.definitionsOnly !== false) {
      rows = await this.repo.findDefinitionsByProject(projectId, status);
    } else if (projectId) {
      rows = await this.repo.findByProject(projectId, status);
    } else if (teamId) {
      rows = await this.repo.findByTeam(teamId, status);
    } else {
      rows = await this.repo.findAll(status);
    }
    if (status) return rows;
    return omitArchivedFamily(rows);
  }

  // ── Export ───────────────────────────────────────────────────────

  async exportAsCSV(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<{ csv: string; filename: string }> {
    const { benchmark, results } =
      await this.getBenchmarkReport(benchmarkId);
    if (!benchmark.config) {
      throw new BenchmarkInvalidStateError(benchmark.status, "export");
    }

    const models = await this.loadModels(benchmark.modelIds);
    const modelNameMap = new Map(
      models.map((m) => [m._id.toString(), m.displayName]),
    );

    const metrics = benchmark.config.metrics;
    const headers = [
      "Model",
      "Sample",
      "Run",
      ...metrics,
      "Latency (ms)",
      "Tokens",
      "Cost",
    ];

    const rows = results.map((r) => [
      modelNameMap.get(r.modelId.toString()) ?? r.modelId.toString(),
      r.sampleIndex,
      r.runIndex,
      ...metrics.map((m) => r.scores[m]?.toFixed(4) ?? ""),
      r.metadata.latencyMs,
      r.metadata.tokenCount,
      r.metadata.cost?.toFixed(6) ?? "",
    ]);

    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const filename = `${benchmark.name.replace(/\s+/g, "_")}_results.csv`;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.export",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        after: { format: "csv" },
        headers: ctx.headers,
      }),
    );

    return { csv, filename };
  }

  async exportAsJSON(
    benchmarkId: ObjectId,
    ctx: BenchmarkContext,
  ): Promise<{ json: Record<string, unknown>; filename: string }> {
    const { benchmark, results } =
      await this.getBenchmarkReport(benchmarkId);

    const models = await this.loadModels(benchmark.modelIds);
    const modelNameMap = new Map(
      models.map((m) => [m._id.toString(), m.displayName]),
    );

    const json: Record<string, unknown> = {
      benchmark: {
        id: benchmark._id,
        name: benchmark.name,
        description: benchmark.description,
        status: benchmark.status,
        config: benchmark.config,
        startedAt: benchmark.startedAt,
        completedAt: benchmark.completedAt,
        createdAt: benchmark.createdAt,
      },
      summary: benchmark.summary,
      models: models.map((m) => ({
        id: m._id,
        name: m.displayName,
        provider: m.providerId,
      })),
      results: this.redactResults(results, benchmark.dataPolicy).map((r) => ({
        model: modelNameMap.get(r.modelId.toString()) ?? r.modelId.toString(),
        modelId: r.modelId,
        sampleIndex: r.sampleIndex,
        runIndex: r.runIndex,
        input: r.input,
        expectedOutput: r.expectedOutput,
        actualOutput: r.actualOutput,
        scores: r.scores,
        metadata: r.metadata,
      })),
    };

    const filename = `${benchmark.name.replace(/\s+/g, "_")}_results.json`;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.export",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        after: { format: "json" },
        headers: ctx.headers,
      }),
    );

    return { json, filename };
  }

  // ── Sharing ─────────────────────────────────────────────────────

  async shareBenchmark(
    benchmarkId: ObjectId,
    userIds: string[],
    ctx: BenchmarkContext,
  ): Promise<SharedWith[]> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }

    if (benchmark.status !== "completed") {
      throw new BenchmarkInvalidStateError(benchmark.status, "share");
    }

    await this.validateOrgMembers(userIds);

    const now = new Date();
    const existingUserIds = new Set(
      (benchmark.sharedWith ?? []).map((s) => s.userId.toString()),
    );

    const newEntries: SharedWith[] = userIds
      .filter((uid) => !existingUserIds.has(uid))
      .map((uid) => ({
        userId: new ObjectId(uid),
        sharedAt: now,
        sharedBy: ctx.actorId,
      }));

    if (newEntries.length > 0) {
      await this.repo.addSharedWith(benchmarkId, newEntries);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "benchmark.share",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        after: { sharedWithUserIds: userIds },
        headers: ctx.headers,
      }),
    );

    return this.repo.getSharedWith(benchmarkId);
  }

  async getSharedWith(benchmarkId: ObjectId): Promise<SharedWith[]> {
    const benchmark = await this.repo.findById(benchmarkId);
    if (!benchmark) {
      throw new BenchmarkNotFoundError(benchmarkId.toString());
    }
    return this.repo.getSharedWith(benchmarkId);
  }

  // ── Backend sync helpers ───────────────────────────────────────────

  private async recordBenchmarkProviderCosts(
    benchmark: BenchmarkDocument,
    rows: BenchmarkResultRow[],
  ): Promise<void> {
    const billed = rows.filter(
      (row) => typeof row.metadata.provider_cost_usd === "number",
    );
    if (billed.length === 0) return;
    const models = await this.loadModels(
      billed.map((row) => new ObjectId(row.model_id)),
    );
    const providerByModel = new Map(
      models.map((model) => [model._id.toString(), model.providerId.toString()]),
    );
    const nameByModel = new Map(models.map((model) => [model._id.toString(), model.displayName]));
    await recordProviderCosts(
      this.db,
      billed.map((row) => {
        const route = routeForProvider(
          benchmark.billingRoutes,
          providerByModel.get(row.model_id),
        );
        return {
          sourceKey: benchmarkCostSourceKey(
            benchmark._id.toString(),
            row.model_id,
            row.sample_index,
            row.run_index,
          ),
          organizationId: this.orgId,
          createdBy: benchmark.spendActorId ?? benchmark.createdBy,
          activityId: benchmark._id.toString(),
          reason: "benchmark_run" as const,
          billingProvider: route.billingProvider,
          ...(route.connectionId ? { connectionId: route.connectionId } : {}),
          modelId: row.model_id,
          displayName:
            row.metadata.served_model || nameByModel.get(row.model_id) || row.model_id,
          providerCostUsd: row.metadata.provider_cost_usd!,
          ...(row.metadata.generation_id ? { generationId: row.metadata.generation_id } : {}),
          ...(row.metadata.provider ? { servingProvider: row.metadata.provider } : {}),
        };
      }),
    );
  }

  private async persistRunResults(
    benchmark: BenchmarkDocument,
    rows: BenchmarkResultRow[],
  ): Promise<BenchmarkDocument> {
    const benchmarkId = benchmark._id;
    const now = new Date();
    const version = benchmark.datasetId && benchmark.datasetVersion != null
      ? await this.datasetRepo.getVersionByNumber(benchmark.datasetId, benchmark.datasetVersion)
      : null;
    const resultDocs: Omit<BenchmarkResultDocument, "_id">[] = rows.map(
      (row) => {
        const testCase = version?.samples[row.sample_index];
        return {
        benchmarkId,
        organizationId: this.orgId,
        modelId: new ObjectId(row.model_id),
        caseId: row.case_id ?? testCase?.id ?? `legacy-${row.sample_index}`,
        caseKind: row.case_kind ?? testCase?.kind ?? "legacy",
        tags: row.tags ?? testCase?.tags ?? [],
        caseMetadata: row.case_metadata ?? testCase?.metadata ?? {},
        sampleIndex: row.sample_index,
        runIndex: row.run_index,
        attempt: row.attempt ?? row.run_index + 1,
        attemptState: row.attempt_state ?? "succeeded",
        ...(row.attempt_error ? { attemptError: row.attempt_error } : {}),
        evaluatorEvidence: row.evaluator_evidence ?? { scores: row.scores },
        input: row.input,
        expectedOutput: row.expected_output,
        actualOutput: row.actual_output,
        scores: row.scores,
        metadata: {
          latencyMs: row.metadata.latency_ms,
          tokenCount: row.metadata.token_count,
          cost: row.metadata.cost,
          ...(row.metadata.prompt_tokens != null
            ? { promptTokens: row.metadata.prompt_tokens }
            : {}),
          ...(row.metadata.completion_tokens != null
            ? { completionTokens: row.metadata.completion_tokens }
            : {}),
          ...(row.metadata.cached_tokens != null
            ? { cachedTokens: row.metadata.cached_tokens }
            : {}),
          ...(row.metadata.reasoning_tokens != null
            ? { reasoningTokens: row.metadata.reasoning_tokens }
            : {}),
          ...(row.metadata.provider_cost_usd != null
            ? { providerCostUsd: row.metadata.provider_cost_usd }
            : {}),
          ...(row.metadata.judge_tokens != null
            ? { judgeTokens: row.metadata.judge_tokens }
            : {}),
          ...(row.metadata.finish_reason ? { finishReason: row.metadata.finish_reason } : {}),
          ...(row.metadata.native_finish_reason
            ? { nativeFinishReason: row.metadata.native_finish_reason }
            : {}),
          ...(row.metadata.generation_id ? { generationId: row.metadata.generation_id } : {}),
          ...(row.metadata.served_model ? { servedModel: row.metadata.served_model } : {}),
          ...(row.metadata.provider ? { provider: row.metadata.provider } : {}),
        },
        createdAt: now,
        updatedAt: now,
      };
      },
    );

    await this.repo.saveResults(resultDocs);
    await this.recordBenchmarkProviderCosts(benchmark, rows);

    const summary = this.computeSummary(
      resultDocs,
      benchmark.modelIds,
      benchmark.config?.metrics ?? [],
      benchmark.judgeSnapshot?.modelId,
      benchmark.progress?.total,
    );

    await this.repo.saveSummary(benchmarkId, summary);

    const models = await this.loadModels(benchmark.modelIds);
    const recommendations = await this.generateBenchmarkRecommendations(
      benchmark,
      summary,
      resultDocs,
      models,
    );
    await this.repo.saveRecommendations(benchmarkId, recommendations);
    const governanceDecision = this.evaluateGovernance(benchmark, resultDocs);
    if (governanceDecision) {
      await this.repo.saveGovernanceDecision(benchmarkId, governanceDecision);
    }

    const total = benchmark.progress?.total ?? resultDocs.length;
    const completed = await this.repo.updateStatus(benchmarkId, "completed", {
      completedAt: new Date(),
      progress: { completed: total, total },
    });

    const actorId = benchmark.spendActorId ?? benchmark.createdBy;
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: actorId, type: "user" },
        action: "benchmark.complete",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        after: { status: "completed", summary },
        headers: new Headers(),
      }),
    );
    await new NotificationService(this.db, this.orgId).publish({
      eventType: "benchmark.completed",
      title: "Benchmark completed",
      message: `${benchmark.name} completed successfully.`,
      href: benchmark.projectId
        ? `/app/projects/${benchmark.projectId}/benchmark/${benchmarkId}`
        : `/app/benchmarks/${benchmarkId}`,
      severity: "info",
      // Whoever started the latest run hears that it finished.
      recipients: uniqueIds([benchmark.spendActorId ?? benchmark.createdBy]),
      data: { benchmarkId: benchmarkId.toString(), projectId: benchmark.projectId?.toString() },
      webhookIdempotencyKey: `benchmark:${benchmarkId}:completed`,
    });
    const webhook = new WebhookService(this.db, this.orgId);
    if (governanceDecision?.status === "failed") {
      await webhook.publish(
        "benchmark.gate_failed",
        { benchmarkId: benchmarkId.toString(), governance: governanceDecision },
        { idempotencyKey: `benchmark:${benchmarkId}:gate_failed` },
      );
    }

    return completed ?? benchmark;
  }

  private async recordSubmitFailure(
    benchmarkId: ObjectId,
    err: unknown,
    log: ReturnType<typeof benchmarkTrace>,
  ): Promise<void> {
    const raw = err instanceof Error ? err.message : String(err);
    await this.failBenchmark(benchmarkId, raw, { completedAt: new Date() }, log, "submit");
  }

  private async failBenchmark(
    benchmarkId: ObjectId,
    raw: string | undefined,
    extra: {
      completedAt?: Date;
      progress?: BenchmarkDocument["progress"];
    },
    log: ReturnType<typeof benchmarkTrace>,
    source: BenchmarkFailureSource,
  ): Promise<BenchmarkDocument | null> {
    const existing = await this.repo.findById(benchmarkId);
    if (existing?.status === "failed" && existing.failureCode) {
      return existing;
    }
    const failure = classifyBenchmarkFailure(raw, source);
    const failureFields = {
      detail: failure.failureDetail,
      code: failure.operatorCode,
      source,
    };
    if (failure.code === "insufficient_credits") {
      log.warn(failureFields, "benchmark run failed");
    } else {
      log.error(failureFields, "benchmark run failed");
    }
    const updated = await this.repo.updateStatus(benchmarkId, "failed", {
      ...extra,
      errorMessage: failure.errorMessage,
      failureCode: failure.operatorCode,
      failureDetail: failure.failureDetail,
      failureSource: source,
    });
    await new WebhookService(this.db, this.orgId).publish(
      "benchmark.failed",
      { benchmarkId: benchmarkId.toString(), failureCode: failure.operatorCode },
      { idempotencyKey: `benchmark:${benchmarkId}:failed` },
    );
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: null, type: "system" },
        action: "benchmark.failed",
        resourceType: "benchmark",
        resourceId: benchmarkId,
        after: { status: "failed", failureCode: failure.operatorCode },
        headers: new Headers(),
      }),
    );
    return updated;
  }

  /**
   * Fill a customer message for a failed run stored before one existed.
   * Does not read the job queue, so a missing job cannot replace the record.
   */
  private async withFailureMessage(
    benchmark: BenchmarkDocument,
  ): Promise<BenchmarkDocument> {
    if (benchmark.status !== "failed") return benchmark;
    if (benchmark.failureCode && benchmark.errorMessage?.trim()) return benchmark;
    if (benchmark.errorMessage?.trim() && !benchmark.failureCode) return benchmark;
    const updated = await this.repo.updateStatus(benchmark._id, "failed", {
      completedAt: benchmark.completedAt ?? new Date(),
      errorMessage: benchmark.errorMessage?.trim() || BENCHMARK_INTERNAL_FAILURE_MESSAGE,
      ...(benchmark.failureCode
        ? {}
        : {
            failureCode: "internal" as const,
            failureDetail: "Original detail was not retained.",
          }),
    });
    return updated ?? benchmark;
  }

  private async refundCreditsIfNeeded(
    benchmarkId: ObjectId,
    benchmark: BenchmarkDocument,
  ): Promise<void> {
    if (!benchmark.datasetId || benchmark.datasetVersion == null || !benchmark.config) {
      throw new BenchmarkInvalidStateError(benchmark.status, "run");
    }

    const creditCost = await this.estimateCreditCostForBenchmark(benchmark);
    if (creditCost <= 0) return;

    const billingRepo = this.billingRepoForOrganization(benchmark.organizationId);

    const [refunds, charges] = await Promise.all([
      billingRepo.getUsageHistory({
        benchmarkId,
        reason: "refund",
        limit: 100,
      }),
      billingRepo.getUsageHistory({
        benchmarkId,
        reason: "benchmark_run",
        limit: 100,
      }),
    ]);
    const charged = charges.reduce((sum, row) => sum + Math.abs(row.amount), 0);
    const refunded = refunds.reduce((sum, row) => sum + Math.abs(row.amount), 0);
    const outstanding = charged - refunded;
    if (outstanding <= 0 || charges.length === 0) return;

    const refundAmount = Math.min(creditCost, outstanding);
    const charge = selectChargeToReverse(charges, refunds);
    await billingRepo.addCredits(
      refundAmount,
      "refund",
      charge
        ? refundLedgerOptions(charge, refundAmount, {
            benchmarkId,
            referenceId: benchmarkId.toString(),
          })
        : { benchmarkId, referenceId: benchmarkId.toString() },
    );
  }

  private evaluateGovernance(
    benchmark: BenchmarkDocument,
    results: Omit<BenchmarkResultDocument, "_id">[],
  ): BenchmarkGovernanceDecision | undefined {
    const baseline = benchmark.baseline;
    if (!baseline) return undefined;
    const outcomes: BenchmarkGateOutcome[] = baseline.gates.map((gate) => {
      const matching = results.filter((result) => {
        if (gate.slice?.tags?.length && !gate.slice.tags.every((tag) => result.tags.includes(tag))) return false;
        return Object.entries(gate.slice?.metadata ?? {}).every(
          ([key, value]) => result.caseMetadata[key] === value,
        );
      });
      const values = matching
        .map((result) => result.scores[gate.metric])
        .filter((value): value is number => typeof value === "number");
      const observed = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
      const passed = observed !== null && (gate.operator === "gte"
        ? observed >= gate.threshold
        : observed <= gate.threshold);
      return { metric: gate.metric, severity: gate.severity, passed, observed, threshold: gate.threshold, ...(gate.slice ? { slice: gate.slice } : {}) };
    });
    return {
      baselineId: baseline.id,
      status: outcomes.some((outcome) => !outcome.passed && outcome.severity === "fail")
        ? "failed"
        : outcomes.some((outcome) => !outcome.passed)
          ? "warned"
          : "passed",
      outcomes,
      evaluatedAt: new Date(),
    };
  }

  private redactResults(
    results: BenchmarkResultDocument[],
    policy: BenchmarkDataPolicy | undefined,
  ): BenchmarkResultDocument[] {
    if (!policy?.redactRawOutputs && policy?.exportRawOutputs !== false) return results;
    return results.map((result) => ({
      ...result,
      input: "[REDACTED]",
      expectedOutput: "[REDACTED]",
      actualOutput: "[REDACTED]",
      evaluatorEvidence: {},
    }));
  }

  // ── Mock benchmark engine (used when persisting locally without backend rows) ──

  private generateMockResults(
    benchmark: BenchmarkDocument,
    samples: Array<{ input: string; expectedOutput: string }>,
    models: ModelDocument[],
  ): Omit<BenchmarkResultDocument, "_id">[] {
    if (!benchmark.config) {
      throw new BenchmarkInvalidStateError(benchmark.status, "generate results");
    }
    const results: Omit<BenchmarkResultDocument, "_id">[] = [];
    const now = new Date();

    for (let si = 0; si < samples.length; si++) {
      const sample = samples[si];

      for (const model of models) {
        for (let ri = 0; ri < benchmark.config.runsPerSample; ri++) {
          const scores: Record<string, number> = {};
          for (const metric of benchmark.config.metrics) {
            scores[metric] = this.mockScore(metric);
          }

          results.push({
            benchmarkId: benchmark._id,
            organizationId: this.orgId,
            modelId: model._id,
            caseId: `legacy-${si}`,
            caseKind: "legacy",
            tags: [],
            caseMetadata: {},
            sampleIndex: si,
            runIndex: ri,
            attempt: ri + 1,
            attemptState: "succeeded",
            evaluatorEvidence: { scores },
            input: sample.input,
            expectedOutput: sample.expectedOutput,
            actualOutput: this.mockOutput(sample.expectedOutput, model.displayName),
            scores,
            metadata: {
              latencyMs: this.mockLatency(model),
              tokenCount: this.mockTokenCount(sample.input, sample.expectedOutput),
              cost: this.mockCost(model),
              promptTokens: Math.round(sample.input.length / 4),
              completionTokens: Math.round(sample.expectedOutput.length / 4),
            },
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }

    return results;
  }

  private mockScore(metric: string): number {
    const baseRanges: Record<string, [number, number]> = {
      accuracy: [0.6, 0.98],
      completeness: [0.55, 0.95],
      relevance: [0.65, 0.99],
      coherence: [0.7, 0.99],
      hallucinationRate: [0.01, 0.3],
      formatCompliance: [0.7, 1.0],
      latency: [0.5, 0.95],
    };

    const range = baseRanges[metric] ?? [0.5, 0.95];
    const value = range[0] + Math.random() * (range[1] - range[0]);
    return parseFloat(value.toFixed(4));
  }

  private mockOutput(expectedOutput: string, modelName: string): string {
    const prefix = `[Mock response from ${modelName}] `;
    const words = expectedOutput.split(" ");
    const keepRatio = 0.7 + Math.random() * 0.3;
    const kept = words.slice(0, Math.ceil(words.length * keepRatio));
    return prefix + kept.join(" ");
  }

  private mockLatency(model: ModelDocument): number {
    const base = latencyP50Ms(model) ?? 200;
    const jitter = base * (0.8 + Math.random() * 0.6);
    return Math.round(jitter);
  }

  private mockTokenCount(input: string, expectedOutput: string): number {
    return Math.round((input.length + expectedOutput.length) / 4);
  }

  private mockCost(model: ModelDocument): number | null {
    const tokensPerCall = 500;
    const pricing = resolveModelPricing(model.pricing);
    if (!hasKnownPrice(pricing)) return null;
    const inputCost = (tokensPerCall / 1000) * pricing.input1kTokens;
    const outputCost = (tokensPerCall / 1000) * pricing.output1kTokens;
    return parseFloat((inputCost + outputCost).toFixed(6));
  }

  // ── Summary computation ───────────────────────────────────────────

  private computeSummary(
    results: Omit<BenchmarkResultDocument, "_id">[],
    modelIds: ObjectId[],
    metrics: string[],
    judgeModelId?: string,
    totalPlanned?: number,
  ): BenchmarkSummary {
    const modelScores = new Map<
      string,
      { totals: Record<string, number>; counts: Record<string, number>; cost: number | null; latency: number; rows: number }
    >();

    for (const modelId of modelIds) {
      modelScores.set(modelId.toString(), {
        totals: Object.fromEntries(metrics.map((metric) => [metric, 0])),
        counts: Object.fromEntries(metrics.map((metric) => [metric, 0])),
        cost: 0,
        latency: 0,
        rows: 0,
      });
    }

    for (const result of results) {
      const entry = modelScores.get(result.modelId.toString());
      if (!entry) continue;
      entry.rows += 1;
      entry.cost = sumCosts([entry.cost, result.metadata.cost]);
      entry.latency += result.metadata.latencyMs;
      for (const metric of metrics) {
        if (result.scores[metric] !== undefined) {
          entry.totals[metric] += result.scores[metric];
          entry.counts[metric] += 1;
        }
      }
    }

    const plannedPerModel = totalPlanned && modelIds.length ? totalPlanned / modelIds.length : 0;
    const rankedInput = [...modelScores.entries()].flatMap(([modelId, entry]) => {
      if (entry.rows === 0) return [];
      const scores: Record<string, number> = {};
      for (const metric of metrics) {
        if (entry.counts[metric] > 0) {
          const isRoutingOutcome = metric === "routing_ticket_pass" || metric === "routing_queue_match" || metric === "routing_topic_match";
          const denominator = isRoutingOutcome ? Math.max(plannedPerModel, entry.counts[metric]) : entry.counts[metric];
          scores[metric] = parseFloat((entry.totals[metric] / denominator).toFixed(4));
        }
      }
      return [{
        modelId,
        scores,
        cost: entry.cost === null ? null : entry.cost / entry.rows,
        latencyMs: entry.latency / entry.rows,
      }];
    });
    const ranks = new Map(
      assignModelRanks(rankedInput, judgeModelId).map((row) => [row.modelId, row]),
    );

    const modelResults: ModelResult[] = rankedInput.map((row) => {
      const assigned = ranks.get(row.modelId);
      return {
        modelId: new ObjectId(row.modelId),
        scores: row.scores,
        rank: assigned?.rank ?? 0,
        ...(assigned?.selfJudged ? { selfJudged: true } : {}),
      };
    });
    modelResults.sort((left, right) => {
      if (left.selfJudged && !right.selfJudged) return 1;
      if (!left.selfJudged && right.selfJudged) return -1;
      return left.rank - right.rank;
    });

    return { modelResults };
  }

  // ── Benchmark-scoped recommendations ─────────────────────────────

  private async generateBenchmarkRecommendations(
    benchmark: BenchmarkDocument,
    summary: BenchmarkSummary,
    results: Omit<BenchmarkResultDocument, "_id">[],
    models: ModelDocument[],
  ): Promise<NonNullable<BenchmarkDocument["recommendations"]>> {
    const compliant = await new ComplianceService(
      this.db,
      this.orgId,
    ).filterModels(models);
    const outsideOrgAccess = new Set(
      (await modelsOutsideOrgAccess(this.db, this.orgId, {
        by: "catalogModelId",
        ids: compliant.allowed.map((model) => model._id.toString()),
      })).map((model) => model.id),
    );
    models = compliant.allowed.filter((model) => !outsideOrgAccess.has(model._id.toString()));
    // Under a hosting list, cost is projected at the cheapest allowed host, not the model's list price.
    const hostPrices = await hostPricesFor(this.db, this.orgId, {
      by: "catalogModelId",
      ids: models.map((model) => model._id.toString()),
    });
    models = models.map((model) => {
      const host = hostPrices.get(model._id.toString());
      return host
        ? { ...model, pricing: { ...model.pricing, input1kTokens: host.inputPer1m / 1000, output1kTokens: host.outputPer1m / 1000 } }
        : model;
    });
    const providers = await this.loadProviders(models);
    const workloadService = new WorkloadProfileService(this.db, this.orgId);
    const workloadProfile = await workloadService.getEffective({
      teamId: benchmark.teamId?.toString(),
      projectId: benchmark.projectId?.toString(),
    });
    if (workloadProfile) {
      await Promise.all(
        models.map((model) =>
          workloadService.capturePricingSnapshot(workloadProfile, model),
        ),
      );
    }
    const modelById = new Map(models.map((m) => [m._id.toString(), m]));
    const scored = summary.modelResults
      .map((modelResult) => {
        const model = modelById.get(modelResult.modelId.toString());
        if (!model) return null;
        const modelResults = results.filter((r) =>
          r.modelId.equals(modelResult.modelId),
        );
        const totalCost = sumCosts(modelResults.map((r) => r.metadata.cost));
        const avgLatency =
          modelResults.length > 0
            ? Math.round(
                modelResults.reduce((sum, r) => sum + r.metadata.latencyMs, 0) /
                  modelResults.length,
              )
            : latencyP50Ms(model);
        return {
          model,
          modelResult,
          quality: rankingQuality(modelResult.scores),
          totalCost,
          avgLatency,
          completedCalls: modelResults.length,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .filter((entry) => !entry.modelResult.selfJudged)
      .filter((entry) => withinBenchmarkLimits(entry, benchmark.requirements, workloadProfile));

    const recommendations: Recommendation[] = [];
    const routing = benchmark.config?.metrics.includes("routing_ticket_pass") ?? false;
    const plannedPerModel = (benchmark.progress?.total ?? 0) / Math.max(1, benchmark.modelIds.length);
    // A model whose cost is unknown can't be called the cheapest or the best value.
    const costCandidates = scored
      .filter((entry): entry is typeof entry & { totalCost: number } => entry.totalCost !== null)
      .filter((entry) => !routing || plannedPerModel <= 0 || entry.completedCalls >= plannedPerModel);
    const performance = [...scored].sort((a, b) => b.quality - a.quality)[0];
    const budget = [...costCandidates].sort((a, b) => a.totalCost - b.totalCost)[0];
    const balanced = [...costCandidates].sort((a, b) => {
      const aRatio = a.totalCost > 0 ? a.quality / a.totalCost : a.quality;
      const bRatio = b.totalCost > 0 ? b.quality / b.totalCost : b.quality;
      return bRatio - aRatio;
    })[0];

    if (performance) {
      recommendations.push(
        this.buildBenchmarkRecommendation(
          "performance",
          performance,
          providers,
          routing ? "Highest share of ticket attempts with both the topic and queue correct."
            : "Highest factual correctness when a reference exists, otherwise the deterministic scores. Faithfulness and retriever scores are reported separately.",
          workloadProfile,
        ),
      );
    }
    if (budget && budget.model._id.toString() !== performance?.model._id.toString()) {
      recommendations.push(
        this.buildBenchmarkRecommendation(
          "budget",
          budget,
          providers,
          "Lowest observed benchmark cost among the models in this run.",
          workloadProfile,
        ),
      );
    } else if (budget) {
      recommendations.push(
        this.buildBenchmarkRecommendation(
          "budget",
          budget,
          providers,
          "Lowest observed cost; also tied with the top evaluated model.",
          workloadProfile,
        ),
      );
    }
    if (balanced) {
      recommendations.push(
        this.buildBenchmarkRecommendation(
          "balanced",
          balanced,
          providers,
          "Best quality-per-dollar tradeoff for the selected scenario.",
          workloadProfile,
        ),
      );
    }

    return {
      projectName: benchmark.scenarioId ?? benchmark.name,
      generatedAt: new Date(),
      recommendations,
      metadata: {
        totalModelsConsidered: models.length,
        modelsExcluded: Math.max(0, models.length - scored.length),
      },
    };
  }

  private buildBenchmarkRecommendation(
    tier: RecommendationTier,
    entry: {
      model: ModelDocument;
      modelResult: ModelResult;
      quality: number;
      totalCost: number | null;
      avgLatency: number | null;
    },
    providers: Map<string, ProviderDocument>,
    rationale: string,
    workloadProfile?: WorkloadProfileDocument | null,
  ): Recommendation {
    const provider = providers.get(entry.model.providerId.toString());
    const observed = entry.totalCost === null ? null : observedTestRunCost(entry.totalCost);
    const projection = workloadProfile
      ? projectCost(
          workloadProfile.scenarios.base,
          {
            inputUsdPer1kTokens: entry.model.pricing?.input1kTokens,
            outputUsdPer1kTokens: entry.model.pricing?.output1kTokens,
            currency: entry.model.pricing?.currency,
          },
          { assumptions: workloadProfile.assumptions },
        )
      : undefined;
    return {
      tier,
      modelId: entry.model._id.toString(),
      providerId: entry.model.providerId.toString(),
      modelName: entry.model.displayName,
      providerName: provider?.name ?? "Unknown",
      ...(observed
        ? { observedTestRunCostUsd: observed.observedTestRunCostUsd, observedTestRunEconomics: observed }
        : {}),
      ...(projection ? projectionFields(projection) : {}),
      performanceScores: entry.modelResult.scores,
      complianceStatus: modelComplianceStatus(entry.model),
      latencyEstimates: {
        p50: entry.avgLatency,
        p95: entry.model.latency?.p95 ?? null,
        p99: entry.model.latency?.p99 ?? null,
      },
      rationale,
    };
  }

  // ── Validation helpers ────────────────────────────────────────────

  private billingRepoForOrganization(organizationId: ObjectId): BillingRepository {
    if (organizationId.equals(this.orgId)) {
      return this.billingRepo;
    }
    return new BillingRepository(this.db, organizationId);
  }

  private async resolveOrgName(organizationId: ObjectId): Promise<string | undefined> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: organizationId }, { projection: { name: 1 } });
    return (org?.name as string) ?? undefined;
  }

  private async throwInsufficientCredits(
    organizationId: ObjectId,
    balance: number,
    required: number,
  ): Promise<never> {
    const orgName = await this.resolveOrgName(organizationId);
    throw new InsufficientCreditsError(balance, required, orgName);
  }

  private async estimateCreditCostForBenchmark(
    benchmark: Pick<
      BenchmarkDocument,
      | "modelIds"
      | "datasetId"
      | "datasetVersion"
      | "config"
      | "runTrigger"
    >,
  ): Promise<number> {
    if (!benchmark.datasetId || benchmark.datasetVersion == null || !benchmark.config) {
      return 0;
    }
    const versionDoc = await this.datasetRepo.getVersionByNumber(
      benchmark.datasetId,
      benchmark.datasetVersion,
    );
    const sampleCount = casesToRun(versionDoc?.samples?.length ?? 0, benchmark.config.caseLimit);
    const modelCount = benchmark.modelIds.length;
    return BenchmarkService.estimateCreditCost(modelCount, sampleCount, {
      runsPerSample: benchmark.config.runsPerSample,
      metrics: benchmark.config.metrics,
      driftReEval: benchmark.runTrigger === "drift",
    });
  }

  private async estimateCreditCostForDefinition(
    definition: BenchmarkDocument,
    config: { metrics: string[]; runsPerSample?: number; caseLimit?: number },
    trigger?: BenchmarkRunTrigger,
  ): Promise<number> {
    const modelIds =
      definition.shortlistedModelIds?.length
        ? definition.shortlistedModelIds
        : definition.modelIds.map((id) => id.toString());
    const versionDoc = await this.datasetRepo.getVersionByNumber(
      definition.datasetId!,
      definition.datasetVersion!,
    );
    const sampleCount = casesToRun(versionDoc?.samples?.length ?? 0, config.caseLimit);
    return BenchmarkService.estimateCreditCost(modelIds.length, sampleCount, {
      runsPerSample: config.runsPerSample,
      metrics: config.metrics,
      driftReEval: trigger === "drift",
    });
  }

  private async deductRunCredits(
    billingRepo: BillingRepository,
    benchmark: BenchmarkDocument,
    creditCost: number,
    sampleCount: number,
    actorId: ObjectId,
  ): Promise<void> {
    if (creditCost <= 0) return;
    const models = await this.loadModels(benchmark.modelIds);
    const providers = await this.loadProviders(models);
    const runs = benchmark.config?.runsPerSample ?? 1;
    const billableSamples = Math.max(0, sampleCount * runs);
    const lines = buildEqualModelLines(
      -creditCost,
      models.map((model) => {
        const pricing = resolveModelPricing(model.pricing);
        const provider = providers.get(model.providerId.toString());
        return {
          modelId: model._id.toString(),
          displayName: model.displayName,
          ...(provider ? { providerSlug: provider.slug } : {}),
          sampleCount: billableSamples,
          unitCredits: 0,
          input1kTokens: pricing.input1kTokens,
          output1kTokens: pricing.output1kTokens,
          currency: pricing.currency,
          rateSource: "charge_time" as const,
        };
      }),
    );
    const newBalance = await billingRepo.deductCredits(creditCost, "benchmark_run", {
      benchmarkId: benchmark._id,
      referenceId: benchmark._id.toString(),
      attribution: {
        activityId: benchmark._id.toString(),
        teamId: benchmark.teamId,
        projectId: benchmark.projectId ?? null,
        createdBy: actorId,
        ...(lines.length > 0 ? { models: lines } : {}),
      },
    });
    if (newBalance === null) {
      await this.throwInsufficientCredits(benchmark.organizationId, await billingRepo.getBalance(), creditCost);
    }
  }

  /**
   * Prompt version a run sends. A drift re-run keeps the approved version; any other run sends the
   * benchmark's chosen prompt. Null when the benchmark has none.
   */
  private async resolvePromptSnapshot(
    source: BenchmarkDocument,
    trigger: BenchmarkDocument["runTrigger"],
  ): Promise<BenchmarkPromptSnapshot | null> {
    const definition = source.kind === "run" && source.definitionId
      ? await this.repo.findById(source.definitionId)
      : source;
    const approved = trigger === "drift" ? definition?.approvedModel?.prompt : undefined;
    const target = approved ?? definition?.promptChoice ?? null;
    if (!target) return null;
    const snapshot = await this.promptSnapshotFor(target);
    if (!snapshot) {
      throw new BenchmarkInvalidStateError(
        source.status,
        "run",
        approved
          ? "The prompt version this model was approved on was deleted. Approve the model again on a current prompt."
          : "This benchmark's prompt was deleted or its version is gone. Pick another prompt on the benchmark and try again.",
      );
    }
    return snapshot;
  }

  /** The prompt text to send for a choice, or null when the prompt or its version no longer exists. */
  private async promptSnapshotFor(choice: BenchmarkPromptChoice): Promise<BenchmarkPromptSnapshot | null> {
    if (!ObjectId.isValid(choice.templateId)) return null;
    const version = await new PromptTemplateService(this.db, this.orgId).findVersionForRun(
      new ObjectId(choice.templateId),
      choice.version,
    );
    return version ? { templateId: version.templateId, version: version.version, name: version.name, body: version.body } : null;
  }

  /** A new benchmark's prompt: the one asked for, else the project's default prompt, else none. */
  private async initialPromptChoice(
    projectId: string | undefined,
    requested: BenchmarkPromptChoice | null | undefined,
  ): Promise<BenchmarkPromptChoice | null> {
    const project = projectId && ObjectId.isValid(projectId) ? new ObjectId(projectId) : undefined;
    if (requested !== undefined) return this.checkPromptChoice(project, requested);
    if (!project) return null;
    const pin = (await new ProjectRepository(this.db, this.orgId).findById(project))?.pinnedPrompt;
    if (!pin) return null;
    // A default whose version is gone starts the benchmark with no prompt rather than failing.
    return this.checkPromptChoice(project, { templateId: pin.templateId.toString(), version: pin.version }).catch(() => null);
  }

  /** The choice, when it names an existing version of a prompt in the benchmark's own project. */
  private async checkPromptChoice(
    projectId: ObjectId | undefined,
    choice: BenchmarkPromptChoice | null,
  ): Promise<BenchmarkPromptChoice | null> {
    if (choice === null) return null;
    const version = ObjectId.isValid(choice.templateId)
      ? await new PromptTemplateService(this.db, this.orgId).findVersionForRun(new ObjectId(choice.templateId), choice.version)
      : null;
    if (!version || !projectId || version.projectId !== projectId.toString()) {
      throw new BenchmarkPromptChoiceError("Pick a prompt version from this project.");
    }
    return { templateId: version.templateId, version: version.version };
  }

  /**
   * What the run scores against from the dataset itself: extraction fields and pass/fail criteria.
   * A run asking for field or criteria scores the dataset can't supply stops before it starts.
   */
  private async datasetScoringForRun(
    datasetId: ObjectId,
    metrics: string[],
    samples: GoldenDatasetSample[],
    status: string,
  ): Promise<{ fieldSchema?: DatasetField[]; criteria?: string[] }> {
    const dataset = await this.datasetRepo.findById(datasetId);
    const wantsFields = metrics.some((metric) => (FIELD_METRIC_IDS as readonly string[]).includes(metric));
    if (wantsFields || dataset?.taskType === "field_extraction") {
      const problem = extractionDatasetProblem(dataset?.fieldSchema, samples);
      if (problem) throw new BenchmarkInvalidStateError(status, "run", problem);
    }
    if (metrics.includes("rubric_score")) {
      const problem = criteriaDatasetProblem(dataset?.criteria, samples);
      if (problem) throw new BenchmarkInvalidStateError(status, "run", problem);
    }
    return { fieldSchema: dataset?.fieldSchema, criteria: dataset?.criteria };
  }

  /**
   * Stops before any credit is spent when a case's file is no longer kept, or when an image
   * case meets a model that can't read images. The worker reads the files from storage.
   */
  private async checkCaseFiles(
    samples: GoldenDatasetSample[],
    modelIds: ObjectId[],
    status: string,
  ): Promise<void> {
    const fileIds = caseFileIds(samples);
    if (fileIds.length === 0) return;
    const files = new CaseFileService(this.db, this.orgId);
    const missing: string[] = [];
    for (const fileId of fileIds) if (!(await files.find(fileId))) missing.push(fileId);
    const models = await this.loadModels(modelIds);
    const problem = caseFileRunProblem(samples, models, missing);
    if (problem) throw new BenchmarkInvalidStateError(status, "run", problem);
  }

  /** Stop before dispatch when a case cannot fill a slot the prompt uses. */
  private assertPromptFitsSamples(
    snapshot: BenchmarkPromptSnapshot,
    samples: GoldenDatasetSample[],
    status: string,
  ): void {
    const missing = missingTemplateSlots(snapshot.body, samples);
    if (missing.length > 0) {
      throw new BenchmarkInvalidStateError(status, "run", describeMissingSlots(missing, samples.length));
    }
  }

  private async validateModelsExist(modelIds: string[]): Promise<void> {
    const objectIds = modelIds.map((id) => new ObjectId(id));

    const count = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .countDocuments({ _id: { $in: objectIds }, status: "active" });

    if (count !== modelIds.length) {
      throw new BenchmarkNotFoundError(
        `One or more model IDs are invalid or inactive`,
      );
    }
    await new ComplianceService(this.db, this.orgId).assertModelsAllowed(modelIds);
    await assertModelsMeetOrgAccess(this.db, this.orgId, { by: "catalogModelId", ids: modelIds });
  }

  /** The judge reads every case and answer, so it must pass the same org and project checks as a candidate. */
  private async assertJudgeAllowed(
    judgeModelId: string | undefined,
    projectId: ObjectId | string | null | undefined,
  ): Promise<void> {
    if (!judgeModelId) return;
    await assertModelsMeetOrgAccess(this.db, this.orgId, { by: "catalogModelId", ids: [judgeModelId] });
    await assertModelsMeetProjectCompliance(this.db, this.orgId, projectId, { by: "catalogModelId", ids: [judgeModelId] });
  }

  private async loadJudgeModel(modelId: string): Promise<ModelDocument | null> {
    if (!ObjectId.isValid(modelId)) return null;
    const [model] = await this.loadModels([new ObjectId(modelId)]);
    return model ?? null;
  }

  private async loadModels(modelIds: ObjectId[]): Promise<ModelDocument[]> {
    return this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({ _id: { $in: modelIds } })
      .toArray();
  }

  private async loadProviders(
    models: ModelDocument[],
  ): Promise<Map<string, ProviderDocument>> {
    const providerIds = [...new Set(models.map((m) => m.providerId.toString()))].map(
      (id) => new ObjectId(id),
    );
    if (providerIds.length === 0) return new Map();
    const providers = await this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .find({ _id: { $in: providerIds } })
      .toArray();
    return new Map(providers.map((p) => [p._id.toString(), p]));
  }

  private async validateOrgMembers(userIds: string[]): Promise<void> {
    const objectIds = userIds.map((id) => new ObjectId(id));

    const count = await this.db
      .collection("memberships")
      .countDocuments({
        organizationId: this.orgId,
        userId: { $in: objectIds },
        status: "active",
      });

    if (count !== userIds.length) {
      throw new Error("One or more user IDs are not active members of this organization");
    }
  }

  private async checkBenchmarkLimit(): Promise<void> {
    const account = await this.billingRepo.findByOrg();
    let limit: number;

    if (account) {
      limit = account.limits.maxBenchmarksPerMonth;
    } else {
      const org = await this.db
        .collection("organizations")
        .findOne({ _id: this.orgId });
      const plan = (org?.plan ?? "free") as OrganizationPlan;
      limit = TIER_LIMITS[plan].maxBenchmarksPerMonth;
    }

    // -1 = unlimited; 0 = no monthly cap (runs are gated by credits only)
    if (limit === -1 || limit === 0) return;

    const currentCount = await this.repo.countThisMonth();
    if (currentCount >= limit) {
      throw new BenchmarkLimitError(limit);
    }
  }
}

function modelComplianceStatus(model: ModelDocument): {
  hipaa: boolean;
  gdpr: boolean;
  soc2: boolean;
} {
  const c = model.compliance;
  return {
    hipaa: c?.hipaa ?? false,
    gdpr: c?.gdpr ?? false,
    soc2: c?.soc2 ?? false,
  };
}

function latencyP50Ms(model: ModelDocument): number | null {
  if (model.latency?.p50 != null) return model.latency.p50;
  const ttftSeconds = model.latency?.medianTimeToFirstTokenSeconds;
  return ttftSeconds != null ? Math.round(ttftSeconds * 1000) : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * A model's run results against the benchmark's limits. Latency and per-request cost are what the run
 * measured; a monthly budget is projected from the workload profile. A limit that cannot be checked
 * (no measured latency, unknown cost, no workload profile) counts as not met.
 */
export function withinBenchmarkLimits(
  entry: {
    avgLatency: number | null;
    totalCost: number | null;
    completedCalls: number;
    model: { pricing?: { input1kTokens?: number; output1kTokens?: number; currency?: string } };
  },
  limits: Pick<NonNullable<BenchmarkDocument["requirements"]>, "maxAvgLatencyMs" | "maxBudget"> | undefined,
  workloadProfile: Pick<WorkloadProfileDocument, "scenarios"> | null | undefined,
): boolean {
  if (!limits) return true;
  // Like a monthly budget with no workload profile, a limit the run could not measure is not met.
  if (limits.maxAvgLatencyMs != null && (entry.avgLatency == null || entry.avgLatency > limits.maxAvgLatencyMs)) {
    return false;
  }
  const perRequest = limits.maxBudget?.perRequestUsd;
  if (
    perRequest != null &&
    entry.completedCalls > 0 &&
    (entry.totalCost === null || entry.totalCost / entry.completedCalls > perRequest)
  ) {
    return false;
  }
  const monthly = limits.maxBudget?.monthlyUsd;
  if (monthly == null) return true;
  if (!workloadProfile) return false;
  return meetsBudget(
    projectCost(workloadProfile.scenarios.base, {
      inputUsdPer1kTokens: entry.model.pricing?.input1kTokens,
      outputUsdPer1kTokens: entry.model.pricing?.output1kTokens,
      currency: entry.model.pricing?.currency,
    }),
    { monthlyUsd: monthly },
  );
}

/** A recommendation's cost fields for one projection. */
function projectionFields(
  projection: ProjectedCost,
): Pick<Recommendation, "projectedMonthlyCost" | "projectedMonthlyCostUsd" | "projectedCostPerRequestUsd" | "projectedAnnualCostUsd" | "costProjection"> {
  const { projectedMonthlyCostUsd: monthly, projectedCostPerRequestUsd: perRequest, projectedAnnualCostUsd: annual } = projection;
  return {
    ...(monthly == null ? {} : { projectedMonthlyCost: round2(monthly), projectedMonthlyCostUsd: monthly }),
    ...(perRequest == null ? {} : { projectedCostPerRequestUsd: perRequest }),
    ...(annual == null ? {} : { projectedAnnualCostUsd: annual }),
    costProjection: projection,
  };
}
