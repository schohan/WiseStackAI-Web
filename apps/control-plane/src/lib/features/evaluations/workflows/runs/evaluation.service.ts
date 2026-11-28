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
  evaluationCostSourceKey,
  recordProviderCosts,
  routeForProvider,
} from "../../../spend/workflows/provider-cost/provider-cost.service";
import {
  estimateEvaluationCredits,
  evalChecksFromMetrics,
  type EvalCheckFlags,
} from "../../../billing/workflows/accounts/credit-costs";
import { formatCreditOutcomes } from "../../../billing/workflows/accounts/credit-outcomes";
import { GoldenDatasetRepository } from "../../../golden-datasets/workflows/datasets/golden-dataset.repository";
import { resolveModelPricing } from "../../../model-registry/workflows/catalog/model-pricing";
import { resolveInferenceId } from "../../../model-registry/workflows/catalog/staged-to-inference";
import {
  STAGED_MODELS_COLLECTION,
  PROVIDERS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { EvaluationScenarioService } from "../../../../modules/evaluation-scenarios/evaluation-scenario.service";
import { inferSuggestedMetrics, metricsForDispatch } from "../../../golden-datasets/workflows/datasets/dataset-metrics";
import { presentSample } from "../../../golden-datasets/workflows/datasets/dataset-profile";
import { assignModelRanks, rankingQuality } from "./model-ranking";
import { JUDGE_PROMPT_TEMPLATE_ID, metricUsesJudge } from "./evaluation.schema";
import type {
  Recommendation,
  RecommendationTier,
} from "../../../../modules/recommendation-engine/recommendation.schema";
import { evaluationBackend } from "../../../../config";
import { jobAttemptBudget } from "../../../../job-retries";

/** Failed result reads per run. Stops a bad payload from being fetched forever. */
const resultReadAttempts = new Map<string, number>();
import type { ExecutionStatusUpdate } from "../../../../modules/cross-service-contracts/execution-status-update";
import { credentialsByCatalogProviderId } from "../../../model-ingestion/workflows/source-management/resolve-credentials";
import { statusCallbackDecision } from "./evaluation-callback-decision";
import {
  classifyEvaluationFailure,
  EVALUATION_INTERNAL_FAILURE_MESSAGE,
  type EvaluationFailureSource,
} from "./evaluation-failure-message";
import { evaluationTrace } from "./evaluation-trace";
import {
  EvaluationBackendClient,
  EvaluationBackendError,
  buildEvalSubmitPayload,
  type EvalJobResultsResponse,
} from "../../../../modules/evaluation-backend-client";
import { PresetRepository } from "../../../../modules/presets/preset.repository";
import { PresetNotFoundError, PresetDatasetTeamMismatchError } from "../../../../modules/presets/preset.schema";
import { getDriftAccess } from "../../../drift/workflows/watch/drift-access";
import { DriftRepository } from "../../../drift/workflows/watch/drift.repository";
import { EvaluationRepository } from "./evaluation.repository";
import {
  type EvaluationDocument,
  type EvaluationResultDocument,
  type EvaluationResultFilters,
  type EvaluationSummary,
  type EvaluationTraceDocument,
  type EvaluationTraceFilters,
  type CreateEvaluationInput,
  type UpdateEvaluationInput,
  type CreateEvaluationRunInput,
  type ModelResult,
  type SharedWith,
  type EvaluationRunTrigger,
  type EvaluationTraceEvent,
  EvaluationNotFoundError,
  EvaluationLimitError,
  EvaluationInvalidStateError,
} from "./evaluation.schema";
import {
  DRIFT_WATCH_TYPES,
  DEFAULT_DRIFT_WATCH_TYPES,
  type EvaluationCanonicalDatasetLink,
  type EvaluationChampionSelection,
  type EvaluationChampionProposal,
  EvaluationChampionReviewError,
  type EvaluationDriftWatchConfig,
  type DriftWatchType,
  EvaluationAcceptChampionError,
  EvaluationDriftWatchError,
} from "./evaluation-governance.schema";
import { DatasetNotFoundError } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import {
  meetsBudget,
  observedTestRunCost,
  platformCredits,
  projectCost,
} from "../../../finops/workflows/portfolio/cost-projection";
import type { WorkloadProfileDocument } from "../../../finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../../finops/workflows/portfolio/workload-profile.service";
import { CostGuardrailService } from "../../../finops/workflows/portfolio/cost-guardrail.service";
import { ComplianceService } from "../../../../modules/compliance/compliance.service";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { WebhookService } from "../../../../modules/webhook/webhook.service";
import type {
  EvaluationBaseline,
  EvaluationDataPolicy,
  EvaluationGateOutcome,
  EvaluationGovernanceDecision,
} from "./evaluation-governance.schema";

/** Balance below this after a run triggers a low-balance warning. */
const LOW_BALANCE_WARNING_THRESHOLD = 500;

// ── Types ────────────────────────────────────────────────────────────

interface EvaluationContext {
  headers: Headers;
  actorId: ObjectId;
}

function isEvaluationDefinition(doc: EvaluationDocument): boolean {
  return (
    doc.kind === "definition" ||
    (!doc.kind && (doc.status === "draft" || doc.status === "archived"))
  );
}

function omitArchivedFamily(rows: EvaluationDocument[]): EvaluationDocument[] {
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

export class EvaluationService {
  private repo: EvaluationRepository;
  private datasetRepo: GoldenDatasetRepository;
  private auditRepo: AuditLogRepository;
  private billingRepo: BillingRepository;
  private scenarioService: EvaluationScenarioService;
  private backendClient: EvaluationBackendClient;

  constructor(
    private db: Db,
    private orgId: ObjectId,
    deps?: { backendClient?: EvaluationBackendClient },
  ) {
    this.repo = new EvaluationRepository(db, orgId);
    this.datasetRepo = new GoldenDatasetRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.billingRepo = new BillingRepository(db, orgId);
    this.scenarioService = new EvaluationScenarioService(db);
    this.backendClient = deps?.backendClient ?? new EvaluationBackendClient();
  }

  /**
   * Compute estimated credit cost for an evaluation (models × samples).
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
    return estimateEvaluationCredits(modelCount, sampleCount, checks, {
      runsPerSample: options?.runsPerSample,
      driftReEval: options?.driftReEval,
    });
  }

  async createEvaluation(
    input: CreateEvaluationInput,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const isDraft = input.draft === true;

    if (input.scenarioId && input.config) {
      const scenario = await this.scenarioService.getScenario(input.scenarioId);
      if (input.config.metrics.length === 0) {
        input.config.metrics = scenario.evalMetrics;
      }
    }

    if (!isDraft) {
      const dataset = await this.datasetRepo.findById(
        new ObjectId(input.datasetId!),
      );
      if (!dataset) {
        throw new EvaluationNotFoundError(
          `Dataset "${input.datasetId}" not found`,
        );
      }

      const versionNumber = input.datasetVersion ?? 1;
      const versionRef = dataset.versions.find((v) => v.version === versionNumber);
      if (!versionRef) {
        throw new EvaluationNotFoundError(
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
          { isSample: dataset.isSample, sampleId: dataset.sampleId },
          versionSamples,
        );
      }

      if (!input.scenarioId && dataset.sampleId) {
        input.scenarioId = dataset.sampleId;
      }

      await this.validateModelsExist(input.modelIds ?? []);
      await this.checkEvaluationLimit();
    } else if (input.modelIds?.length) {
      await this.validateModelsExist(input.modelIds);
    }

    const evaluation = await this.repo.create(input, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.create",
        resourceType: "evaluation",
        resourceId: evaluation._id,
        after: { name: evaluation.name, status: evaluation.status },
        headers: ctx.headers,
      }),
    );

    return evaluation;
  }

  async runEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const log = evaluationTrace("service.runEvaluation", {
      orgId: this.orgId.toString(),
      userId: ctx.actorId.toString(),
      evaluationId: evaluationId.toString(),
      jobId: evaluationId.toString(),
    });
    log.info("run evaluation started");

    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      log.warn("evaluation not found");
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    const status = evaluation.status as string;
    if (status !== "queued" && status !== "pending") {
      log.warn({ status: evaluation.status }, "invalid state for run");
      throw new EvaluationInvalidStateError(evaluation.status, "run");
    }

    if (!evaluation.datasetId || evaluation.datasetVersion == null || !evaluation.config) {
      throw new EvaluationInvalidStateError(evaluation.status, "run");
    }

    const versionDoc = await this.datasetRepo.getVersionByNumber(
      evaluation.datasetId,
      evaluation.datasetVersion,
    );
    const samples = (versionDoc?.samples ?? []).map(presentSample);
    const dispatchedMetrics = metricsForDispatch(evaluation.config.metrics, samples);
    if (dispatchedMetrics.length < evaluation.config.metrics.length) {
      log.info({
        definitionId: evaluation.definitionId?.toString(),
        skippedMetrics: evaluation.config.metrics.filter((metric) => !dispatchedMetrics.includes(metric)),
      }, "skipped evaluation metrics unavailable for dataset");
    }
    if (dispatchedMetrics.some(metricUsesJudge) && !evaluation.config.judge?.modelId) {
      throw new EvaluationInvalidStateError(
        evaluation.status,
        "run",
        "Select a judge model before running metrics that use an LLM judge.",
      );
    }
    const modelCount = evaluation.modelIds.length;
    const sampleCount = samples.length;
    const creditCost = await this.estimateCreditCostForEvaluation(evaluation);

    const totalWork =
      modelCount * sampleCount * evaluation.config.runsPerSample;

    try {
      if (creditCost > 0) {
        const billingRepo = this.billingRepoForOrganization(evaluation.organizationId);
        await this.deductRunCredits(
          billingRepo,
          evaluation,
          creditCost,
          sampleCount,
          ctx.actorId,
        );
      }

      const models = await this.loadModels(evaluation.modelIds);
      if (models.length === 0) {
        log.error(
          { modelIds: evaluation.modelIds.map((id) => id.toString()) },
          "no models resolved for evaluation",
        );
        throw new Error(
          "No models found for this evaluation. Check that selected models still exist in the registry.",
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
      const runner = evaluationBackend.defaultMockScenario ? "mock" : "live";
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
      await this.repo.setRunBilling(evaluation._id, billingRoutes, ctx.actorId, modelSnapshots);
      evaluation.billingRoutes = billingRoutes;
      evaluation.spendActorId = ctx.actorId;
      evaluation.modelSnapshots = [...modelSnapshots];
      const judgeModelId = evaluation.config.judge?.modelId;
      const judgeModel = judgeModelId ? await this.loadJudgeModel(judgeModelId) : null;
      if (dispatchedMetrics.some(metricUsesJudge) && !judgeModel) {
        throw new Error("Judge model was not found in the registry.");
      }
      if (judgeModel) {
        const judgeProvider = (await this.loadProviders([judgeModel])).get(judgeModel.providerId.toString());
        evaluation.judgeSnapshot = {
          modelId: judgeModel._id.toString(),
          displayName: judgeModel.displayName,
          promptTemplateId: evaluation.config.judge?.promptTemplateId ?? JUDGE_PROMPT_TEMPLATE_ID,
          temperature: evaluation.config.judge?.temperature ?? 0,
        };
        await this.repo.setJudgeSnapshot(evaluation._id, evaluation.judgeSnapshot);
        if (!credentialsByProviderId.has(judgeModel.providerId.toString())) {
          const judgeCredentials = await credentialsByCatalogProviderId(this.db, [judgeModel.providerId]);
          for (const [providerId, creds] of judgeCredentials) {
            credentialsByProviderId.set(providerId, creds);
          }
        }
        if (judgeProvider) providersById.set(judgeModel.providerId.toString(), judgeProvider);
      }
      const payload = buildEvalSubmitPayload({
        evaluation: {
          ...evaluation,
          config: { ...evaluation.config, metrics: dispatchedMetrics },
        },
        organizationId: this.orgId,
        samples,
        models,
        mockScenario: evaluationBackend.defaultMockScenario,
        credentialsByProviderId,
        providersById,
        judgeModel,
      });

      log.info(
        {
          creditCost,
          totalWork,
          backendUrl: evaluationBackend.baseUrl,
        },
        "submitting to evaluation backend",
      );

      await this.backendClient.submitRun(payload);
    } catch (err) {
      if (creditCost > 0) {
        try {
          await this.refundCreditsIfNeeded(evaluationId, evaluation);
          log.info({ creditCost }, "credits refunded after evaluation failure");
        } catch (refundErr) {
          log.error({ err: refundErr }, "credit refund failed");
        }
      }
      await this.recordRunFailure(evaluationId, err, log);
      throw err;
    }

    const queued = await this.repo.updateStatus(evaluationId, "queued", {
      progress: { completed: 0, total: totalWork },
    });

    log.info({ status: "queued", totalWork }, "evaluation submitted");

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.run",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { status: "queued" },
        after: { status: "queued", submitted: true },
        headers: ctx.headers,
      }),
    );

    return queued ?? evaluation;
  }

  /**
   * Pull latest job status from the evaluation backend and mirror into MongoDB.
   * Fetches and persists results when the backend reports completed.
   */
  async syncFromBackend(
    evaluationId: ObjectId,
    ctx?: EvaluationContext,
  ): Promise<EvaluationDocument | null> {
    const log = evaluationTrace("service.syncFromBackend", {
      orgId: this.orgId.toString(),
      evaluationId: evaluationId.toString(),
      jobId: evaluationId.toString(),
    });

    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (
      evaluation.status === "completed" &&
      (await this.repo.hasResults(evaluationId))
    ) {
      return evaluation;
    }

    if (
      evaluation.status === "completed" ||
      evaluation.status === "failed" ||
      evaluation.status === "cancelled"
    ) {
      return evaluation;
    }

    const jobId = evaluationId.toString();
    let remote;
    try {
      remote = await this.backendClient.getStatus(jobId);
    } catch (err) {
      if (
        err instanceof EvaluationBackendError &&
        err.statusCode === 404 &&
        err.code === "not_found"
      ) {
        log.warn(
          { jobId },
          "backend job not found; marking evaluation failed and refunding credits",
        );
        const updated = await this.failEvaluation(
          evaluationId,
          "backend job not found",
          { completedAt: new Date() },
          log,
          "sync",
        );
        await this.refundCreditsIfNeeded(evaluationId, evaluation);
        return updated ?? evaluation;
      }
      log.error({ err }, "sync getStatus failed");
      return {
        ...evaluation,
        errorMessage:
          "Still checking this job. The last status check did not succeed, so it may look unchanged.",
      };
    }
    log.debug(
      { remoteStatus: remote.status, progress: remote.progress },
      "backend status received",
    );
    const total = evaluation.progress?.total ?? 0;
    const completedUnits =
      remote.progress != null && total > 0
        ? Math.min(total, Math.round(remote.progress * total))
        : evaluation.progress?.completed ?? 0;

    const progress =
      total > 0 ? { completed: completedUnits, total } : evaluation.progress;

    if (remote.status === "running" || remote.status === "queued") {
      return (
        (await this.repo.updateStatus(evaluationId, remote.status, {
          startedAt:
            remote.status === "running" && !evaluation.startedAt
              ? new Date()
              : evaluation.startedAt,
          progress,
        })) ?? evaluation
      );
    }

    if (remote.status === "failed") {
      const updated = await this.failEvaluation(
        evaluationId,
        remote.error_message ?? remote.message,
        { completedAt: new Date(), progress },
        log,
        "sync",
      );
      await this.refundCreditsIfNeeded(evaluationId, evaluation);
      return updated;
    }

    if (remote.status === "cancelled") {
      const updated = await this.repo.updateStatus(evaluationId, remote.status, {
        completedAt: new Date(),
        progress,
      });
      await this.refundCreditsIfNeeded(evaluationId, evaluation);
      return updated;
    }

    if (remote.status === "completed") {
      if (!(await this.repo.hasResults(evaluationId))) {
        let remoteResults;
        try {
          remoteResults = await this.backendClient.getResults(jobId);
          resultReadAttempts.delete(jobId);
        } catch (err) {
          const attempt = (resultReadAttempts.get(jobId) ?? 0) + 1;
          resultReadAttempts.set(jobId, attempt);
          const budget = jobAttemptBudget(evaluation.config?.maxRetries);
          log.error({ err, attempt, budget }, "sync getResults failed");
          if (attempt >= budget) {
            resultReadAttempts.delete(jobId);
            const updated = await this.failEvaluation(
              evaluationId,
              "evaluation results could not be read",
              { completedAt: new Date(), progress },
              log,
              "result_persist",
            );
            await this.refundCreditsIfNeeded(evaluationId, evaluation);
            return updated ?? evaluation;
          }
          return {
            ...evaluation,
            progress: progress ?? evaluation.progress,
            errorMessage:
              "This job finished, but the results could not be saved yet. It stays in progress until they can be read.",
          };
        }
        try {
          return await this.persistBackendResults(
            evaluation,
            remoteResults,
            ctx,
          );
        } catch (err) {
          const raw = err instanceof Error ? err.message : String(err);
          const updated = await this.failEvaluation(
            evaluationId,
            raw,
            { completedAt: new Date() },
            log,
            "result_persist",
          );
          await this.refundCreditsIfNeeded(evaluationId, evaluation);
          return updated ?? evaluation;
        }
      }
      return (
        (await this.repo.updateStatus(evaluationId, "completed", {
          completedAt: evaluation.completedAt ?? new Date(),
          progress: progress ?? { completed: total, total },
        })) ?? evaluation
      );
    }

    return evaluation;
  }

  async getEvaluation(
    evaluationId: ObjectId,
    ctx?: EvaluationContext,
  ): Promise<EvaluationDocument | null> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) return null;
    if (
      evaluation.status === "queued" ||
      evaluation.status === "running"
    ) {
      return this.syncFromBackend(evaluationId, ctx);
    }
    if (evaluation.status === "failed") {
      return this.withFailureMessage(evaluation);
    }
    return evaluation;
  }

  /**
   * Returns estimated credit cost for an evaluation (for UI / Flow 2.2).
   * Based on models × samples.
   */
  async getEstimatedCreditCost(
    evaluationId: ObjectId,
  ): Promise<{
    estimatedCredits: number;
    economics: ReturnType<typeof platformCredits>;
    modelCount: number;
    sampleCount: number;
    creditBalance: number;
    sufficient: boolean;
    outcomes: ReturnType<typeof formatCreditOutcomes>;
  }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    if (!evaluation.datasetId || evaluation.datasetVersion == null || !evaluation.config) {
      throw new EvaluationInvalidStateError(evaluation.status, "run");
    }

    const versionDoc = await this.datasetRepo.getVersionByNumber(
      evaluation.datasetId,
      evaluation.datasetVersion,
    );
    const sampleCount = versionDoc?.samples?.length ?? 0;
    const modelCount = evaluation.modelIds.length;
    const estimatedCredits = await this.estimateCreditCostForEvaluation(evaluation);
    const creditBalance = await this.billingRepoForOrganization(
      evaluation.organizationId,
    ).getBalance();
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
      sufficient: creditBalance >= estimatedCredits,
      outcomes,
    };
  }

  async getEvaluationReport(
    evaluationId: ObjectId,
    ctx?: EvaluationContext,
  ): Promise<{
    evaluation: EvaluationDocument;
    results: EvaluationResultDocument[];
    total: number;
  }> {
    const evaluation = await this.getEvaluation(evaluationId, ctx);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    const { results, total } = await this.repo.getResults(evaluationId, 0, 500);

    return { evaluation, results, total };
  }

  async getResults(
    evaluationId: ObjectId,
    skip = 0,
    limit = 100,
    filtersOrCtx: EvaluationResultFilters | EvaluationContext = {},
    ctx?: EvaluationContext,
  ): Promise<{
    results: EvaluationResultDocument[];
    total: number;
  }> {
    const filters = "actorId" in filtersOrCtx ? {} : filtersOrCtx;
    const callbackContext = "actorId" in filtersOrCtx ? filtersOrCtx : ctx;
    const evaluation = await this.getEvaluation(evaluationId, callbackContext);
    if (!evaluation) throw new EvaluationNotFoundError(evaluationId.toString());
    const page = await this.repo.getResults(evaluationId, skip, limit, filters);
    return {
      ...page,
      results: this.redactResults(page.results, evaluation.dataPolicy),
    };
  }

  async getTraceEvents(
    evaluationId: ObjectId,
    skip = 0,
    limit = 100,
    filters: EvaluationTraceFilters = {},
  ): Promise<{ traces: EvaluationTraceDocument[]; total: number }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) throw new EvaluationNotFoundError(evaluationId.toString());
    return this.repo.getTraceEvents(evaluationId, skip, limit, filters);
  }

  async getRecommendations(
    evaluationId: ObjectId,
  ): Promise<EvaluationDocument["recommendations"] | null> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    return evaluation.recommendations ?? null;
  }

  async selectRecommendation(
    evaluationId: ObjectId,
    tier: RecommendationTier,
    selectionReason: string | undefined,
    ctx: EvaluationContext,
    skipGuardrail = false,
    guardrailOverrideReason?: string,
  ): Promise<EvaluationDocument> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    if (evaluation.status !== "completed") {
      throw new EvaluationInvalidStateError(evaluation.status, "select recommendation");
    }
    const recommendation = evaluation.recommendations?.recommendations.find(
      (entry) => entry.tier === tier,
    );
    if (!recommendation) {
      throw new Error(`Recommendation tier "${tier}" is not available`);
    }
    if (!skipGuardrail) {
      await new CostGuardrailService(this.db, this.orgId).enforceSelection({
        teamId: evaluation.teamId?.toString(),
        workspaceId: evaluation.presetId?.toString(),
        selectionType: "recommendation",
        resourceId: evaluationId,
        modelId: recommendation.modelId,
        costs: recommendation,
        overrideReason: guardrailOverrideReason,
        ctx,
      });
    }

    const updated = await this.repo.selectRecommendation(
      evaluationId,
      tier,
      ctx.actorId,
      selectionReason,
      guardrailOverrideReason,
    );
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "recommendation.select",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: {
          selectedTier: evaluation.recommendations?.selectedTier,
        },
        after: { selectedTier: tier, selectionReason, guardrailOverrideReason },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async updateEvaluation(
    evaluationId: ObjectId,
    input: UpdateEvaluationInput,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const before = await this.repo.findById(evaluationId);
    if (!before) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    const candidateIds = input.shortlistedModelIds ?? input.modelIds;
    if (candidateIds?.length) await this.validateModelsExist(candidateIds);

    const updated = await this.repo.update(evaluationId, input);
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.update",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async copyEvaluation(
    evaluationId: ObjectId,
    workspaceId: ObjectId,
    teamId: ObjectId,
    runId: ObjectId | undefined,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const definition = await this.requireDefinition(evaluationId);
    if (!definition.presetId?.equals(workspaceId) || !definition.teamId?.equals(teamId)) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    let source = definition;
    const copiedFrom: NonNullable<EvaluationDocument["copiedFrom"]> = {
      evaluationId: evaluationId.toString(),
      name: definition.name,
    };
    if (runId) {
      const runs = await this.repo.findRunsForDefinition(evaluationId);
      const index = runs.findIndex((run) => run.kind === "run" && run._id.equals(runId));
      const run = runs[index];
      if (!run || !run.teamId?.equals(teamId)) {
        throw new EvaluationNotFoundError(runId.toString());
      }
      source = run;
      copiedFrom.runId = runId.toString();
      copiedFrom.runNumber = runs.length - index;
    }

    if (source.datasetId) {
      const dataset = await this.datasetRepo.findById(source.datasetId);
      if (dataset?.scope === "evaluation" && dataset.teamId?.equals(teamId) &&
          (dataset.evaluationId?.equals(evaluationId) || dataset.evaluationId?.equals(source._id) ||
            definition.copiedFrom?.evaluationDatasetId === source.datasetId.toString())) {
        copiedFrom.evaluationDatasetId = source.datasetId.toString();
      }
    }

    const draft = await this.repo.createCopyDraft(definition, source, copiedFrom, ctx.actorId);
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.create",
        resourceType: "evaluation",
        resourceId: draft._id,
        after: { name: draft.name, status: draft.status, copiedFrom },
        headers: ctx.headers,
      }),
    );
    return draft;
  }

  async archiveEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const before = await this.requireDefinition(evaluationId);
    if (before.status === "archived") return before;
    if (before.status !== "draft" && before.status !== "active") {
      throw new EvaluationInvalidStateError(before.status, "archive");
    }

    const updated = await this.repo.archiveDefinition(evaluationId, before.status);
    if (!updated) throw new EvaluationNotFoundError(evaluationId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.archive",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { status: before.status },
        after: { status: updated.status },
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  async restoreEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const before = await this.requireDefinition(evaluationId);
    if (before.status !== "archived") {
      throw new EvaluationInvalidStateError(before.status, "restore");
    }
    const status =
      before.statusBeforeArchive === "draft" || before.statusBeforeArchive === "active"
        ? before.statusBeforeArchive
        : before.datasetId
          ? "active"
          : "draft";
    const updated = await this.repo.restoreDefinition(evaluationId, status);
    if (!updated) throw new EvaluationNotFoundError(evaluationId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.restore",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { status: before.status },
        after: { status: updated.status },
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  /**
   * Permanently remove an evaluation that has never been run.
   * A draft that already has a run must be deleted, not discarded.
   */
  async discardDraftEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<void> {
    const definition = await this.requireDefinition(evaluationId);
    if (definition.status !== "draft") {
      throw new EvaluationInvalidStateError(definition.status, "discard");
    }
    const runs = await this.repo.findRunsForDefinition(evaluationId);
    if (runs.some((run) => !run._id.equals(evaluationId))) {
      throw new EvaluationInvalidStateError(
        definition.status,
        "discard",
        "This evaluation has already been run.",
      );
    }

    const datasets = await this.datasetRepo.findByEvaluation(evaluationId);
    for (const dataset of datasets) {
      await this.datasetRepo.deleteVersionsByDataset(dataset._id);
      await this.datasetRepo.delete(dataset._id);
    }

    const deleted = await this.repo.deleteDefinitionCascade(evaluationId);
    if (!deleted) throw new EvaluationNotFoundError(evaluationId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.discard",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: {
          name: definition.name,
          status: definition.status,
        },
        after: null,
        headers: ctx.headers,
      }),
    );
  }

  async deleteEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<void> {
    const definition = await this.requireDefinition(evaluationId);
    const runs = await this.repo.findRunsForDefinition(evaluationId);
    for (const run of runs) {
      if (run._id.equals(evaluationId)) continue;
      if (run.status === "queued" || run.status === "running") {
        await this.cancelEvaluation(run._id, ctx);
      }
    }

    const deleted = await this.repo.deleteDefinitionCascade(evaluationId);
    if (!deleted) throw new EvaluationNotFoundError(evaluationId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.delete",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: {
          name: definition.name,
          status: definition.status,
          runCount: runs.filter((run) => !run._id.equals(evaluationId)).length,
        },
        after: null,
        headers: ctx.headers,
      }),
    );
  }

  private async requireDefinition(evaluationId: ObjectId): Promise<EvaluationDocument> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) throw new EvaluationNotFoundError(evaluationId.toString());
    if (!isEvaluationDefinition(evaluation)) {
      throw new EvaluationInvalidStateError(evaluation.status, "manage definition");
    }
    return evaluation;
  }

  /**
   * Submit a recommendation tier as the proposed champion. It is not promoted
   * (no `championSelection`, no drift watch) until a different user approves
   * it via `reviewChampion`. Cost guardrails run here, at proposal time.
   */
  async proposeChampion(
    evaluationId: ObjectId,
    input: {
      tier: RecommendationTier;
      reason?: string;
      guardrailOverrideReason?: string;
    },
    ctx: EvaluationContext,
  ): Promise<{ evaluation: EvaluationDocument; proposal: EvaluationChampionProposal }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (evaluation.status !== "completed") {
      throw new EvaluationAcceptChampionError(
        `Evaluation must be completed (current status: ${evaluation.status})`,
      );
    }

    const tierRec = evaluation.recommendations?.recommendations.find(
      (r) => r.tier === input.tier,
    );
    if (!tierRec) {
      throw new EvaluationAcceptChampionError(
        `Recommendation tier "${input.tier}" is not available for this evaluation`,
      );
    }

    await new CostGuardrailService(this.db, this.orgId).enforceSelection({
      teamId: evaluation.teamId?.toString(),
      workspaceId: evaluation.presetId?.toString(),
      selectionType: "champion",
      resourceId: evaluationId,
      modelId: tierRec.modelId,
      costs: tierRec,
      overrideReason: input.guardrailOverrideReason,
      ctx,
    });

    try {
      await this.selectRecommendation(
        evaluationId,
        input.tier,
        input.reason,
        ctx,
        true,
        input.guardrailOverrideReason,
      );
    } catch (err) {
      if (err instanceof EvaluationInvalidStateError) {
        throw new EvaluationAcceptChampionError(err.message);
      }
      throw err;
    }

    const proposal: EvaluationChampionProposal = {
      modelId: tierRec.modelId,
      tier: input.tier,
      status: "proposed",
      proposedAt: new Date(),
      proposedBy: ctx.actorId,
      ...(input.reason ? { reason: input.reason } : {}),
    };

    const updated = await this.repo.setChampionProposal(evaluationId, proposal);
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.champion.propose",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { championProposal: evaluation.championProposal },
        after: { championProposal: proposal },
        headers: ctx.headers,
      }),
    );

    await this.publishDecisionEvent(evaluation, "proposed", proposal, tierRec.modelName);

    return { evaluation: updated, proposal };
  }

  /**
   * Approve or reject the pending proposal. Approval promotes it to
   * `championSelection` (also on the parent definition). The proposer cannot
   * review their own proposal; the route checks `evaluation.approve`.
   */
  async reviewChampion(
    evaluationId: ObjectId,
    input: { decision: "approve" | "reject"; note?: string },
    ctx: EvaluationContext,
  ): Promise<{
    evaluation: EvaluationDocument;
    suggestLinkCanonicalDataset: boolean;
    linkCanonicalDatasetHint?: { datasetId: string; datasetVersion: number };
  }> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    const pending = evaluation.championProposal;
    if (!pending || pending.status !== "proposed") {
      throw new EvaluationChampionReviewError(
        "There is no model decision waiting for approval on this evaluation.",
        "NO_PENDING_PROPOSAL",
      );
    }
    if (pending.proposedBy.equals(ctx.actorId)) {
      throw new EvaluationChampionReviewError(
        "You proposed this model, so someone else must approve or reject it.",
        "SELF_APPROVAL",
      );
    }

    const now = new Date();
    const reviewed: EvaluationChampionProposal = {
      ...pending,
      status: input.decision === "approve" ? "approved" : "rejected",
      reviewedAt: now,
      reviewedBy: ctx.actorId,
      ...(input.note ? { reviewNote: input.note } : {}),
    };

    let updated = await this.repo.setChampionProposal(evaluationId, reviewed);
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    const hadCanonical = Boolean(evaluation.canonicalDataset);

    if (input.decision === "approve") {
      const selection: EvaluationChampionSelection = {
        modelId: pending.modelId,
        tier: pending.tier,
        acceptedAt: pending.proposedAt,
        acceptedBy: pending.proposedBy,
        approvedAt: now,
        approvedBy: ctx.actorId,
      };
      const withChampion = await this.repo.setChampionSelection(evaluationId, selection);
      if (!withChampion) {
        throw new EvaluationNotFoundError(evaluationId.toString());
      }
      updated = withChampion;
      if (evaluation.kind === "run" && evaluation.definitionId) {
        await this.repo.setChampionSelection(evaluation.definitionId, selection);
      }
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action:
          input.decision === "approve"
            ? "evaluation.champion.approve"
            : "evaluation.champion.reject",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { championProposal: pending },
        after: {
          championProposal: reviewed,
          ...(input.decision === "approve" ? { championSelection: updated.championSelection } : {}),
        },
        headers: ctx.headers,
      }),
    );

    const approved = input.decision === "approve";
    const modelName = evaluation.recommendations?.recommendations.find(
      (r) => r.modelId === pending.modelId,
    )?.modelName;
    await this.publishDecisionEvent(
      evaluation,
      approved ? "approved" : "rejected",
      reviewed,
      modelName,
    );

    return {
      evaluation: updated,
      suggestLinkCanonicalDataset: approved && !hadCanonical,
      linkCanonicalDatasetHint:
        !approved || hadCanonical || !evaluation.datasetId
          ? undefined
          : {
              datasetId: evaluation.datasetId.toString(),
              datasetVersion: evaluation.datasetVersion ?? 1,
            },
    };
  }

  private async publishDecisionEvent(
    evaluation: EvaluationDocument,
    status: "proposed" | "approved" | "rejected",
    proposal: EvaluationChampionProposal,
    modelName: string | undefined,
  ): Promise<void> {
    const model = modelName ?? proposal.modelId;
    const copy = {
      proposed: {
        title: "Model decision awaiting approval",
        message: `${model} was proposed for ${evaluation.name}. Review it to promote it.`,
        severity: "warning" as const,
      },
      approved: {
        title: "Model decision approved",
        message: `${model} was approved for ${evaluation.name}. You can now turn on drift watch.`,
        severity: "info" as const,
      },
      rejected: {
        title: "Model decision rejected",
        message: `${model} was rejected for ${evaluation.name}.`,
        severity: "warning" as const,
      },
    }[status];
    try {
      await new NotificationService(this.db, this.orgId).publish({
        eventType: `evaluation.decision.${status}`,
        ...copy,
        href: evaluation.presetId
          ? `/app/workspaces/${evaluation.presetId}/evaluations/${evaluation._id}`
          : `/app/evaluations/${evaluation._id}`,
        data: {
          evaluationId: evaluation._id.toString(),
          presetId: evaluation.presetId?.toString(),
          modelId: proposal.modelId,
          tier: proposal.tier,
          status,
        },
        webhookIdempotencyKey: `evaluation:${evaluation._id}:decision:${status}:${(proposal.reviewedAt ?? proposal.proposedAt).getTime()}`,
      });
    } catch {
      // Notifications are best-effort; the decision itself is already saved and audited.
    }
  }

  async linkCanonicalDataset(
    evaluationId: ObjectId,
    input: { datasetId: string; datasetVersion: number } | null,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const before = await this.repo.findById(evaluationId);
    if (!before) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (input === null) {
      const updated = await this.repo.setCanonicalDataset(evaluationId, null);
      if (!updated) {
        throw new EvaluationNotFoundError(evaluationId.toString());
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
      throw new EvaluationAcceptChampionError(
        `Dataset version ${input.datasetVersion} not found for this dataset`,
      );
    }

    if (
      before.teamId &&
      dataset.teamId &&
      !dataset.teamId.equals(before.teamId) &&
      dataset.scope === "team"
    ) {
      throw new PresetDatasetTeamMismatchError();
    }

    const link: EvaluationCanonicalDatasetLink = {
      datasetId: dataset._id,
      datasetVersion: input.datasetVersion,
      linkedAt: new Date(),
      linkedBy: ctx.actorId,
    };

    const updated = await this.repo.setCanonicalDataset(evaluationId, link);
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.update",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { canonicalDataset: before.canonicalDataset },
        after: { canonicalDataset: link },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async setDriftWatch(
    evaluationId: ObjectId,
    input: {
      enabled: boolean;
      types?: DriftWatchType[];
      functionalRecheck?: boolean;
      maxChallengers?: number;
    },
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const before = await this.repo.findById(evaluationId);
    if (!before) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (input.enabled) {
      if (!before.championSelection) {
        throw new EvaluationDriftWatchError(
          "Get the chosen model approved for this evaluation before enabling drift monitoring.",
        );
      }

      const access = await getDriftAccess(this.db, this.orgId);
      if (!access.featureEnabled) {
        throw new EvaluationDriftWatchError(
          "Drift monitoring is not enabled for this organization.",
        );
      }
      if (!access.creditsSufficient) {
        throw new EvaluationDriftWatchError(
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
        throw new EvaluationDriftWatchError(
          "maxChallengers must be an integer from 1 to 10",
        );
      }

      const functionalRecheck =
        input.functionalRecheck ?? before.driftWatch?.functionalRecheck;
      const maxChallengers =
        input.maxChallengers ?? before.driftWatch?.maxChallengers;
      const config: EvaluationDriftWatchConfig = {
        enabled: true,
        enabledAt: before.driftWatch?.enabledAt ?? new Date(),
        enabledBy: before.driftWatch?.enabledBy ?? ctx.actorId,
        types,
        ...(functionalRecheck === undefined ? {} : { functionalRecheck }),
        ...(maxChallengers === undefined ? {} : { maxChallengers }),
      };

      const updated = await this.repo.setDriftWatch(evaluationId, config);
      if (!updated) {
        throw new EvaluationNotFoundError(evaluationId.toString());
      }
      await new DriftRepository(this.db, this.orgId).getConfig();
      return updated;
    }

    const updated = await this.repo.setDriftWatch(evaluationId, null);
    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    return updated;
  }

  async cancelEvaluation(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (
      evaluation.status !== "queued" &&
      evaluation.status !== "running"
    ) {
      throw new EvaluationInvalidStateError(evaluation.status, "cancel");
    }

    try {
      await this.backendClient.cancelRun(evaluationId.toString());
    } catch {
      // Best-effort; local state still moves to cancelled.
    }
    await this.syncFromBackend(evaluationId, ctx);

    const updated = await this.repo.updateStatus(evaluationId, "cancelled");

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.cancel",
        resourceType: "evaluation",
        resourceId: evaluationId,
        before: { status: evaluation.status },
        after: { status: "cancelled" },
        headers: ctx.headers,
      }),
    );

    if (!updated) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    await new WebhookService(this.db, this.orgId).publish(
      "evaluation.cancelled",
      { evaluationId: evaluationId.toString() },
      { idempotencyKey: `evaluation:${evaluationId}:cancelled` },
    );
    return updated;
  }

  /** Resolve a definition document from an id that may be a run or legacy flat eval. */
  async resolveDefinition(
    evaluationId: ObjectId,
  ): Promise<EvaluationDocument | null> {
    const doc = await this.repo.findById(evaluationId);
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
    input: CreateEvaluationRunInput,
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const definition = await this.repo.findById(definitionId);
    if (!definition) {
      throw new EvaluationNotFoundError(definitionId.toString());
    }

    const isDefinition = isEvaluationDefinition(definition);
    if (!isDefinition) {
      throw new EvaluationInvalidStateError(
        definition.status,
        "create run on non-definition",
      );
    }
    if (definition.status === "archived") {
      throw new EvaluationInvalidStateError(definition.status, "create run");
    }
    if (input.idempotencyKey) {
      const existing = await this.repo.findRunByIdempotencyKey(
        definitionId,
        input.idempotencyKey,
      );
      if (existing) return existing;
    }

    if (!definition.datasetId || definition.datasetVersion == null) {
      throw new EvaluationInvalidStateError(definition.status, "run without dataset");
    }

    const modelIds =
      definition.shortlistedModelIds?.length
        ? definition.shortlistedModelIds
        : definition.modelIds.map((id) => id.toString());
    if (modelIds.length === 0) {
      throw new EvaluationInvalidStateError(definition.status, "run without models");
    }

    const config = input.config ?? definition.defaultConfig;
    if (!config || config.metrics.length === 0) {
      throw new EvaluationInvalidStateError(definition.status, "run without config");
    }

    await this.validateModelsExist(modelIds);
    await this.checkEvaluationLimit();

    const existingRuns = await this.repo.findRunsForDefinition(definitionId);
    const activeRun = existingRuns.find(
      (run) => run.status === "queued" || run.status === "running",
    );
    if (activeRun) {
      throw new EvaluationInvalidStateError(
        activeRun.status,
        "re-run",
        "A job is already running for this evaluation. Wait for it to finish before starting another.",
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
    await new WebhookService(this.db, this.orgId).publish(
      "evaluation.queued",
      { evaluationId: run._id.toString(), definitionId: definitionId.toString() },
      { idempotencyKey: `evaluation:${run._id}:queued` },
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
        action: "evaluation.run.create",
        resourceType: "evaluation_run",
        resourceId: run._id,
        after: {
          definitionId: definitionId.toString(),
          trigger,
          status: run.status,
        },
        headers: ctx.headers,
      }),
    );

    await this.runEvaluation(run._id, ctx);
    const refreshed = await this.repo.findById(run._id);
    return refreshed ?? run;
  }

  async configureGovernance(
    evaluationId: ObjectId,
    input: { baseline?: EvaluationBaseline; dataPolicy?: EvaluationDataPolicy },
    ctx: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const definition = await this.requireDefinition(evaluationId);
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
    const updated = await this.repo.setGovernance(evaluationId, input);
    if (!updated) throw new EvaluationNotFoundError(evaluationId.toString());
    await this.auditRepo.log(createAuditEntry({
      organizationId: this.orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "evaluation.governance.configure",
      resourceType: "evaluation",
      resourceId: evaluationId,
      before: { baseline: definition.baseline, dataPolicy: definition.dataPolicy },
      after: { baseline: updated.baseline, dataPolicy: updated.dataPolicy },
      headers: ctx.headers,
    }));
    return updated;
  }

  async listRunsForDefinition(
    definitionId: ObjectId,
  ): Promise<EvaluationDocument[]> {
    const definition = await this.repo.findById(definitionId);
    if (!definition) {
      throw new EvaluationNotFoundError(definitionId.toString());
    }
    const runs = await this.repo.findRunsForDefinition(definitionId);
    return Promise.all(runs.map((run) => this.withFailureMessage(run)));
  }

  async listDefinitionsWithRuns(
    presetId: ObjectId,
    options?: { archived?: boolean },
  ): Promise<Array<{ definition: EvaluationDocument; runs: EvaluationDocument[] }>> {
    const definitions = options?.archived
      ? await this.repo.findDefinitionsByPreset(presetId, "archived")
      : await this.repo.findDefinitionsByPreset(presetId);
    const ids = definitions.map((d) => d._id);
    const allRuns = await this.repo.findRunsByDefinitionIds(ids);
    const runsByDef = new Map<string, EvaluationDocument[]>();
    for (const run of allRuns) {
      const key = run.definitionId!.toString();
      const list = runsByDef.get(key) ?? [];
      list.push(run);
      runsByDef.set(key, list);
    }
    return definitions.map((definition) => ({
      definition,
      runs: runsByDef.get(definition._id.toString()) ?? [],
    }));
  }

  async listDefinitions(
    presetId: ObjectId,
    status?: EvaluationDocument["status"],
  ): Promise<EvaluationDocument[]> {
    return this.repo.findDefinitionsByPreset(presetId, status);
  }

  async listEvaluations(
    teamId?: ObjectId,
    projectId?: ObjectId,
    status?: EvaluationDocument["status"],
    presetId?: ObjectId,
    options?: { definitionsOnly?: boolean },
  ): Promise<EvaluationDocument[]> {
    let rows: EvaluationDocument[];
    if (presetId && options?.definitionsOnly !== false) {
      rows = await this.repo.findDefinitionsByPreset(presetId, status);
    } else if (presetId) {
      rows = await this.repo.findByPreset(presetId, status);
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
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<{ csv: string; filename: string }> {
    const { evaluation, results } =
      await this.getEvaluationReport(evaluationId);
    if (!evaluation.config) {
      throw new EvaluationInvalidStateError(evaluation.status, "export");
    }

    const models = await this.loadModels(evaluation.modelIds);
    const modelNameMap = new Map(
      models.map((m) => [m._id.toString(), m.displayName]),
    );

    const metrics = evaluation.config.metrics;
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
      r.metadata.cost.toFixed(6),
    ]);

    const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
    const filename = `${evaluation.name.replace(/\s+/g, "_")}_results.csv`;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.export",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { format: "csv" },
        headers: ctx.headers,
      }),
    );

    return { csv, filename };
  }

  async exportAsJSON(
    evaluationId: ObjectId,
    ctx: EvaluationContext,
  ): Promise<{ json: Record<string, unknown>; filename: string }> {
    const { evaluation, results } =
      await this.getEvaluationReport(evaluationId);

    const models = await this.loadModels(evaluation.modelIds);
    const modelNameMap = new Map(
      models.map((m) => [m._id.toString(), m.displayName]),
    );

    const json: Record<string, unknown> = {
      evaluation: {
        id: evaluation._id,
        name: evaluation.name,
        description: evaluation.description,
        status: evaluation.status,
        config: evaluation.config,
        startedAt: evaluation.startedAt,
        completedAt: evaluation.completedAt,
        createdAt: evaluation.createdAt,
      },
      summary: evaluation.summary,
      models: models.map((m) => ({
        id: m._id,
        name: m.displayName,
        provider: m.providerId,
      })),
      results: this.redactResults(results, evaluation.dataPolicy).map((r) => ({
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

    const filename = `${evaluation.name.replace(/\s+/g, "_")}_results.json`;

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.export",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { format: "json" },
        headers: ctx.headers,
      }),
    );

    return { json, filename };
  }

  // ── Sharing ─────────────────────────────────────────────────────

  async shareEvaluation(
    evaluationId: ObjectId,
    userIds: string[],
    ctx: EvaluationContext,
  ): Promise<SharedWith[]> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }

    if (evaluation.status !== "completed") {
      throw new EvaluationInvalidStateError(evaluation.status, "share");
    }

    await this.validateOrgMembers(userIds);

    const now = new Date();
    const existingUserIds = new Set(
      (evaluation.sharedWith ?? []).map((s) => s.userId.toString()),
    );

    const newEntries: SharedWith[] = userIds
      .filter((uid) => !existingUserIds.has(uid))
      .map((uid) => ({
        userId: new ObjectId(uid),
        sharedAt: now,
        sharedBy: ctx.actorId,
      }));

    if (newEntries.length > 0) {
      await this.repo.addSharedWith(evaluationId, newEntries);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "evaluation.share",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { sharedWithUserIds: userIds },
        headers: ctx.headers,
      }),
    );

    return this.repo.getSharedWith(evaluationId);
  }

  async getSharedWith(evaluationId: ObjectId): Promise<SharedWith[]> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) {
      throw new EvaluationNotFoundError(evaluationId.toString());
    }
    return this.repo.getSharedWith(evaluationId);
  }

  // ── Backend sync helpers ───────────────────────────────────────────

  private async recordEvaluationProviderCosts(
    evaluation: EvaluationDocument,
    remote: EvalJobResultsResponse,
  ): Promise<void> {
    const billed = remote.results.filter(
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
          evaluation.billingRoutes,
          providerByModel.get(row.model_id),
        );
        return {
          sourceKey: evaluationCostSourceKey(
            evaluation._id.toString(),
            row.model_id,
            row.sample_index,
            row.run_index,
          ),
          organizationId: this.orgId,
          createdBy: evaluation.spendActorId ?? evaluation.createdBy,
          activityId: evaluation._id.toString(),
          reason: "evaluation_run" as const,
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

  private async persistBackendResults(
    evaluation: EvaluationDocument,
    remote: EvalJobResultsResponse,
    ctx?: EvaluationContext,
  ): Promise<EvaluationDocument> {
    const evaluationId = evaluation._id;
    const now = new Date();
    const version = evaluation.datasetId && evaluation.datasetVersion != null
      ? await this.datasetRepo.getVersionByNumber(evaluation.datasetId, evaluation.datasetVersion)
      : null;
    const resultDocs: Omit<EvaluationResultDocument, "_id">[] = remote.results.map(
      (row) => {
        const testCase = version?.samples[row.sample_index];
        return {
        evaluationId,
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
    await this.recordEvaluationProviderCosts(evaluation, remote);

    const summary = this.computeSummary(
      resultDocs,
      evaluation.modelIds,
      evaluation.config?.metrics ?? [],
      evaluation.judgeSnapshot?.modelId,
      evaluation.progress?.total,
    );

    await this.repo.saveSummary(evaluationId, summary);

    const models = await this.loadModels(evaluation.modelIds);
    const recommendations = await this.generateEvaluationRecommendations(
      evaluation,
      summary,
      resultDocs,
      models,
    );
    await this.repo.saveRecommendations(evaluationId, recommendations);
    const governanceDecision = this.evaluateGovernance(evaluation, resultDocs);
    if (governanceDecision) {
      await this.repo.saveGovernanceDecision(evaluationId, governanceDecision);
    }

    const total = evaluation.progress?.total ?? resultDocs.length;
    const completed = await this.repo.updateStatus(evaluationId, "completed", {
      completedAt: new Date(),
      progress: { completed: total, total },
    });

    const actorId = ctx?.actorId ?? evaluation.createdBy;
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: actorId, type: "user" },
        action: "evaluation.complete",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { status: "completed", summary },
        headers: ctx?.headers ?? new Headers(),
      }),
    );
    await new NotificationService(this.db, this.orgId).publish({
      eventType: "evaluation.completed",
      title: "Evaluation completed",
      message: `${evaluation.name} completed successfully.`,
      href: evaluation.presetId
        ? `/app/workspaces/${evaluation.presetId}/evaluations/${evaluationId}`
        : `/app/evaluations/${evaluationId}`,
      severity: "info",
      inApp: false,
      data: { evaluationId: evaluationId.toString(), presetId: evaluation.presetId?.toString() },
      webhookIdempotencyKey: `evaluation:${evaluationId}:completed`,
    });
    const webhook = new WebhookService(this.db, this.orgId);
    if (governanceDecision?.status === "failed") {
      await webhook.publish(
        "evaluation.gate_failed",
        { evaluationId: evaluationId.toString(), governance: governanceDecision },
        { idempotencyKey: `evaluation:${evaluationId}:gate_failed` },
      );
    }

    return completed ?? evaluation;
  }

  async applyStatusCallback(
    evaluationId: ObjectId,
    update: ExecutionStatusUpdate,
  ): Promise<"ok" | "not_found" | "conflict"> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) return "not_found";
    const decision = statusCallbackDecision(evaluation.status, update.status);
    if (decision === "conflict") return "conflict";
    if (decision === "idempotent") return "ok";

    const total = evaluation.progress?.total ?? 0;
    const completedUnits =
      update.progress != null && total > 0
        ? Math.min(total, Math.round(update.progress * total))
        : evaluation.progress?.completed ?? 0;
    const progress = total > 0 ? { completed: completedUnits, total } : evaluation.progress;

    if (decision === "defer_completed") {
      if (progress) {
        await this.repo.updateStatus(evaluationId, evaluation.status, { progress });
      }
      return "ok";
    }

    if (update.status === "failed") {
      const updated = await this.failEvaluation(
        evaluationId,
        update.message,
        { completedAt: new Date(), progress },
        evaluationTrace("service.applyStatusCallback", {
          orgId: this.orgId.toString(),
          evaluationId: evaluationId.toString(),
          jobId: evaluationId.toString(),
        }),
        "status_callback",
      );
      await this.refundCreditsIfNeeded(evaluationId, evaluation);
      return updated ? "ok" : "not_found";
    }

    const terminal = update.status === "cancelled";
    const updated = await this.repo.updateStatus(evaluationId, update.status, {
      startedAt:
        update.status === "running" && !evaluation.startedAt ? new Date() : evaluation.startedAt,
      ...(terminal ? { completedAt: new Date() } : {}),
      progress,
    });
    if (terminal) {
      await this.refundCreditsIfNeeded(evaluationId, evaluation);
    }
    if (updated && (update.status === "running" || update.status === "cancelled")) {
      await new WebhookService(this.db, this.orgId).publish(
        update.status === "running" ? "evaluation.running" : "evaluation.cancelled",
        { evaluationId: evaluationId.toString(), progress },
        { idempotencyKey: `evaluation:${evaluationId}:${update.status}` },
      );
    }
    return updated ? "ok" : "not_found";
  }

  async applyTraceCallback(
    evaluationId: ObjectId,
    events: EvaluationTraceEvent[],
  ): Promise<"ok" | "not_found" | "conflict"> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) return "not_found";
    if (events.some((event) => event.run_id !== evaluationId.toString())) {
      return "conflict";
    }
    await this.repo.saveTraceEvents(evaluationId, events);
    return "ok";
  }

  async applyResultCallback(
    evaluationId: ObjectId,
    remote: EvalJobResultsResponse,
  ): Promise<"ok" | "not_found" | "conflict"> {
    const evaluation = await this.repo.findById(evaluationId);
    if (!evaluation) return "not_found";
    if (evaluation.status === "failed" || evaluation.status === "cancelled") {
      return "conflict";
    }
    if (await this.repo.hasResults(evaluationId)) {
      if (evaluation.status !== "completed") {
        const total = evaluation.progress?.total ?? remote.results.length;
        await this.repo.updateStatus(evaluationId, "completed", {
          completedAt: evaluation.completedAt ?? new Date(),
          progress: { completed: total, total },
        });
      }
      return "ok";
    }
    await this.persistBackendResults(evaluation, remote);
    return "ok";
  }

  private async recordRunFailure(
    evaluationId: ObjectId,
    err: unknown,
    log: ReturnType<typeof evaluationTrace>,
  ): Promise<void> {
    const raw = err instanceof Error ? err.message : String(err);
    await this.failEvaluation(evaluationId, raw, { completedAt: new Date() }, log, "submit");
  }

  private async failEvaluation(
    evaluationId: ObjectId,
    raw: string | undefined,
    extra: {
      completedAt?: Date;
      progress?: EvaluationDocument["progress"];
    },
    log: ReturnType<typeof evaluationTrace>,
    source: EvaluationFailureSource,
  ): Promise<EvaluationDocument | null> {
    const existing = await this.repo.findById(evaluationId);
    if (existing?.status === "failed" && existing.failureCode) {
      return existing;
    }
    const failure = classifyEvaluationFailure(raw, source);
    const failureFields = {
      definitionId: existing?.definitionId?.toString(),
      detail: failure.failureDetail,
      code: failure.operatorCode,
      source,
    };
    if (failure.code === "insufficient_credits") {
      log.warn(failureFields, "evaluation run failed");
    } else {
      log.error(failureFields, "evaluation run failed");
    }
    const updated = await this.repo.updateStatus(evaluationId, "failed", {
      ...extra,
      errorMessage: failure.errorMessage,
      failureCode: failure.operatorCode,
      failureDetail: failure.failureDetail,
      failureSource: source,
    });
    await new WebhookService(this.db, this.orgId).publish(
      "evaluation.failed",
      { evaluationId: evaluationId.toString(), failureCode: failure.operatorCode },
      { idempotencyKey: `evaluation:${evaluationId}:failed` },
    );
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: null, type: "system" },
        action: "evaluation.failed",
        resourceType: "evaluation",
        resourceId: evaluationId,
        after: { status: "failed", failureCode: failure.operatorCode },
        headers: new Headers(),
      }),
    );
    return updated;
  }

  /**
   * Fill a customer message for a failed run stored before one existed.
   * Does not ask the execution plane, so a missing job cannot replace the record.
   */
  private async withFailureMessage(
    evaluation: EvaluationDocument,
  ): Promise<EvaluationDocument> {
    if (evaluation.status !== "failed") return evaluation;
    if (evaluation.failureCode && evaluation.errorMessage?.trim()) return evaluation;
    if (evaluation.errorMessage?.trim() && !evaluation.failureCode) return evaluation;
    const updated = await this.repo.updateStatus(evaluation._id, "failed", {
      completedAt: evaluation.completedAt ?? new Date(),
      errorMessage: evaluation.errorMessage?.trim() || EVALUATION_INTERNAL_FAILURE_MESSAGE,
      ...(evaluation.failureCode
        ? {}
        : {
            failureCode: "internal" as const,
            failureDetail: "Original detail was not retained.",
          }),
    });
    return updated ?? evaluation;
  }

  private async refundCreditsIfNeeded(
    evaluationId: ObjectId,
    evaluation: EvaluationDocument,
  ): Promise<void> {
    if (!evaluation.datasetId || evaluation.datasetVersion == null || !evaluation.config) {
      throw new EvaluationInvalidStateError(evaluation.status, "run");
    }

    const creditCost = await this.estimateCreditCostForEvaluation(evaluation);
    if (creditCost <= 0) return;

    const billingRepo = this.billingRepoForOrganization(evaluation.organizationId);

    const [refunds, charges] = await Promise.all([
      billingRepo.getUsageHistory({
        evaluationId,
        reason: "refund",
        limit: 100,
      }),
      billingRepo.getUsageHistory({
        evaluationId,
        reason: "evaluation_run",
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
            evaluationId,
            referenceId: evaluationId.toString(),
          })
        : { evaluationId, referenceId: evaluationId.toString() },
    );
  }

  private evaluateGovernance(
    evaluation: EvaluationDocument,
    results: Omit<EvaluationResultDocument, "_id">[],
  ): EvaluationGovernanceDecision | undefined {
    const baseline = evaluation.baseline;
    if (!baseline) return undefined;
    const outcomes: EvaluationGateOutcome[] = baseline.gates.map((gate) => {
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
    results: EvaluationResultDocument[],
    policy: EvaluationDataPolicy | undefined,
  ): EvaluationResultDocument[] {
    if (!policy?.redactRawOutputs && policy?.exportRawOutputs !== false) return results;
    return results.map((result) => ({
      ...result,
      input: "[REDACTED]",
      expectedOutput: "[REDACTED]",
      actualOutput: "[REDACTED]",
      evaluatorEvidence: {},
    }));
  }

  // ── Mock evaluation engine (used when persisting locally without backend rows) ──

  private generateMockResults(
    evaluation: EvaluationDocument,
    samples: Array<{ input: string; expectedOutput: string }>,
    models: ModelDocument[],
  ): Omit<EvaluationResultDocument, "_id">[] {
    if (!evaluation.config) {
      throw new EvaluationInvalidStateError(evaluation.status, "generate results");
    }
    const results: Omit<EvaluationResultDocument, "_id">[] = [];
    const now = new Date();

    for (let si = 0; si < samples.length; si++) {
      const sample = samples[si];

      for (const model of models) {
        for (let ri = 0; ri < evaluation.config.runsPerSample; ri++) {
          const scores: Record<string, number> = {};
          for (const metric of evaluation.config.metrics) {
            scores[metric] = this.mockScore(metric);
          }

          results.push({
            evaluationId: evaluation._id,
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

  private mockCost(model: ModelDocument): number {
    const tokensPerCall = 500;
    const pricing = resolveModelPricing(model.pricing);
    const inputCost = (tokensPerCall / 1000) * pricing.input1kTokens;
    const outputCost = (tokensPerCall / 1000) * pricing.output1kTokens;
    return parseFloat((inputCost + outputCost).toFixed(6));
  }

  // ── Summary computation ───────────────────────────────────────────

  private computeSummary(
    results: Omit<EvaluationResultDocument, "_id">[],
    modelIds: ObjectId[],
    metrics: string[],
    judgeModelId?: string,
    totalPlanned?: number,
  ): EvaluationSummary {
    const modelScores = new Map<
      string,
      { totals: Record<string, number>; counts: Record<string, number>; cost: number; latency: number; rows: number }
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
      entry.cost += result.metadata.cost;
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
        cost: entry.cost / entry.rows,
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

  // ── Evaluation-scoped recommendations ─────────────────────────────

  private async generateEvaluationRecommendations(
    evaluation: EvaluationDocument,
    summary: EvaluationSummary,
    results: Omit<EvaluationResultDocument, "_id">[],
    models: ModelDocument[],
  ): Promise<NonNullable<EvaluationDocument["recommendations"]>> {
    const compliant = await new ComplianceService(
      this.db,
      this.orgId,
    ).filterModels(models);
    models = compliant.allowed;
    const providers = await this.loadProviders(models);
    const workloadService = new WorkloadProfileService(this.db, this.orgId);
    const workloadProfile = await workloadService.getEffective({
      teamId: evaluation.teamId?.toString(),
      workspaceId: evaluation.presetId?.toString(),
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
        const totalCost = modelResults.reduce((sum, r) => sum + r.metadata.cost, 0);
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
      .filter((entry) => {
        const budget = evaluation.requirements?.maxBudget;
        if (!budget) return true;
        if (!workloadProfile) return false;
        return meetsBudget(
          projectCost(workloadProfile.scenarios.base, {
            inputUsdPer1kTokens: entry.model.pricing?.input1kTokens,
            outputUsdPer1kTokens: entry.model.pricing?.output1kTokens,
            currency: entry.model.pricing?.currency,
          }),
          budget,
        );
      });

    const recommendations: Recommendation[] = [];
    const routing = evaluation.config?.metrics.includes("routing_ticket_pass") ?? false;
    const plannedPerModel = (evaluation.progress?.total ?? 0) / Math.max(1, evaluation.modelIds.length);
    const costCandidates = routing && plannedPerModel > 0
      ? scored.filter((entry) => entry.completedCalls >= plannedPerModel)
      : scored;
    const performance = [...scored].sort((a, b) => b.quality - a.quality)[0];
    const budget = [...costCandidates].sort((a, b) => a.totalCost - b.totalCost)[0];
    const balanced = [...costCandidates].sort((a, b) => {
      const aRatio = a.totalCost > 0 ? a.quality / a.totalCost : a.quality;
      const bRatio = b.totalCost > 0 ? b.quality / b.totalCost : b.quality;
      return bRatio - aRatio;
    })[0];

    if (performance) {
      recommendations.push(
        this.buildEvaluationRecommendation(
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
        this.buildEvaluationRecommendation(
          "budget",
          budget,
          providers,
          "Lowest observed evaluation cost among the models in this run.",
          workloadProfile,
        ),
      );
    } else if (budget) {
      recommendations.push(
        this.buildEvaluationRecommendation(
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
        this.buildEvaluationRecommendation(
          "balanced",
          balanced,
          providers,
          "Best quality-per-dollar tradeoff for the selected scenario.",
          workloadProfile,
        ),
      );
    }

    return {
      presetName: evaluation.scenarioId ?? evaluation.name,
      generatedAt: new Date(),
      recommendations,
      metadata: {
        totalModelsConsidered: models.length,
        modelsExcluded: Math.max(0, models.length - scored.length),
      },
    };
  }

  private buildEvaluationRecommendation(
    tier: RecommendationTier,
    entry: {
      model: ModelDocument;
      modelResult: ModelResult;
      quality: number;
      totalCost: number;
      avgLatency: number | null;
    },
    providers: Map<string, ProviderDocument>,
    rationale: string,
    workloadProfile?: WorkloadProfileDocument | null,
  ): Recommendation {
    const provider = providers.get(entry.model.providerId.toString());
    const observed = observedTestRunCost(entry.totalCost);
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
    const monthly = projection?.projectedMonthlyCostUsd ?? undefined;
    return {
      tier,
      modelId: entry.model._id.toString(),
      providerId: entry.model.providerId.toString(),
      modelName: entry.model.displayName,
      providerName: provider?.name ?? "Unknown",
      observedTestRunCostUsd: observed.observedTestRunCostUsd,
      observedTestRunEconomics: observed,
      ...(monthly == null
        ? {}
        : {
            projectedMonthlyCost: round2(monthly),
            projectedMonthlyCostUsd: monthly,
          }),
      ...(projection?.projectedCostPerRequestUsd == null
        ? {}
        : { projectedCostPerRequestUsd: projection.projectedCostPerRequestUsd }),
      ...(projection?.projectedAnnualCostUsd == null
        ? {}
        : { projectedAnnualCostUsd: projection.projectedAnnualCostUsd }),
      ...(projection ? { costProjection: projection } : {}),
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

  private async estimateCreditCostForEvaluation(
    evaluation: Pick<
      EvaluationDocument,
      | "modelIds"
      | "datasetId"
      | "datasetVersion"
      | "config"
      | "runTrigger"
    >,
  ): Promise<number> {
    if (!evaluation.datasetId || evaluation.datasetVersion == null || !evaluation.config) {
      return 0;
    }
    const versionDoc = await this.datasetRepo.getVersionByNumber(
      evaluation.datasetId,
      evaluation.datasetVersion,
    );
    const sampleCount = versionDoc?.samples?.length ?? 0;
    const modelCount = evaluation.modelIds.length;
    return EvaluationService.estimateCreditCost(modelCount, sampleCount, {
      runsPerSample: evaluation.config.runsPerSample,
      metrics: evaluation.config.metrics,
      driftReEval: evaluation.runTrigger === "drift",
    });
  }

  private async estimateCreditCostForDefinition(
    definition: EvaluationDocument,
    config: { metrics: string[]; runsPerSample?: number },
    trigger?: EvaluationRunTrigger,
  ): Promise<number> {
    const modelIds =
      definition.shortlistedModelIds?.length
        ? definition.shortlistedModelIds
        : definition.modelIds.map((id) => id.toString());
    const versionDoc = await this.datasetRepo.getVersionByNumber(
      definition.datasetId!,
      definition.datasetVersion!,
    );
    const sampleCount = versionDoc?.samples?.length ?? 0;
    return EvaluationService.estimateCreditCost(modelIds.length, sampleCount, {
      runsPerSample: config.runsPerSample,
      metrics: config.metrics,
      driftReEval: trigger === "drift",
    });
  }

  private async deductRunCredits(
    billingRepo: BillingRepository,
    evaluation: EvaluationDocument,
    creditCost: number,
    sampleCount: number,
    actorId: ObjectId,
  ): Promise<void> {
    if (creditCost <= 0) return;
    const balance = await billingRepo.getBalance();
    if (balance < creditCost) {
      await this.throwInsufficientCredits(evaluation.organizationId, balance, creditCost);
    }
    const models = await this.loadModels(evaluation.modelIds);
    const providers = await this.loadProviders(models);
    const runs = evaluation.config?.runsPerSample ?? 1;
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
    const newBalance = await billingRepo.deductCredits(creditCost, "evaluation_run", {
      evaluationId: evaluation._id,
      referenceId: evaluation._id.toString(),
      attribution: {
        activityId: evaluation._id.toString(),
        teamId: evaluation.teamId,
        projectId: evaluation.projectId ?? null,
        workspaceId: evaluation.presetId ?? null,
        createdBy: actorId,
        ...(lines.length > 0 ? { models: lines } : {}),
      },
    });
    if (newBalance === null) {
      await this.throwInsufficientCredits(evaluation.organizationId, balance, creditCost);
    }
  }

  private async validateModelsExist(modelIds: string[]): Promise<void> {
    const objectIds = modelIds.map((id) => new ObjectId(id));

    const count = await this.db
      .collection(STAGED_MODELS_COLLECTION)
      .countDocuments({ _id: { $in: objectIds }, status: "active" });

    if (count !== modelIds.length) {
      throw new EvaluationNotFoundError(
        `One or more model IDs are invalid or inactive`,
      );
    }
    await new ComplianceService(this.db, this.orgId).assertModelsAllowed(modelIds);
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

  private async checkEvaluationLimit(): Promise<void> {
    const account = await this.billingRepo.findByOrg();
    let limit: number;

    if (account) {
      limit = account.limits.maxEvaluationsPerMonth;
    } else {
      const org = await this.db
        .collection("organizations")
        .findOne({ _id: this.orgId });
      const plan = (org?.plan ?? "free") as OrganizationPlan;
      limit = TIER_LIMITS[plan].maxEvaluationsPerMonth;
    }

    // -1 = unlimited; 0 = no monthly cap (runs are gated by credits only)
    if (limit === -1 || limit === 0) return;

    const currentCount = await this.repo.countThisMonth();
    if (currentCount >= limit) {
      throw new EvaluationLimitError(limit);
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
