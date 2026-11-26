import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { BillingRepository } from "../../../billing/workflows/accounts/billing.repository";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import { InsufficientCreditsError, type CreditLedgerWriteOptions } from "../../../billing/workflows/accounts/billing.schema";
import {
  CREDIT_COSTS,
  estimateModelMatcherCredits,
} from "../../../billing/workflows/accounts/credit-costs";
import {
  buildEqualModelLines,
  refundLedgerOptions,
  selectChargeToReverse,
} from "../../../spend/workflows/reporting/credit-spend-lines";
import { loadInferenceRateSnapshots } from "../../../spend/workflows/reporting/credit-spend-rates";
import { EvaluationRepository } from "../../../evaluations/workflows/runs/evaluation.repository";
import { InferenceRegistryService } from "../../../model-registry/workflows/catalog/inference-registry.service";
import { ModelRegistryRepository } from "../../../model-registry/workflows/catalog/model-registry.repository";
import { observedTestRunCost, projectCost } from "../../../finops/workflows/portfolio/cost-projection";
import type {
  NamedPlanningScenario,
  WorkloadScenario,
} from "../../../finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../../finops/workflows/portfolio/workload-profile.service";
import { ModelScoringService } from "../../../model-scoring/workflows/scoring/model-scoring.service";
import { ScoringProfileValidationError } from "../../../model-scoring/workflows/scoring/model-scoring.schema";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";
import { ComplianceService } from "../../../../modules/compliance/compliance.service";
import { getComplianceAccess } from "../../../../modules/compliance/compliance-access";
import { CompliancePolicyRepository } from "../../../../modules/compliance/compliance.repository";
import { providerUsageFromWire } from "../../../../provider-usage";
import { recordProviderCosts } from "../../../spend/workflows/provider-cost/provider-cost.service";
import {
  resolveInferenceCredentials,
  toInferenceCredentialWire,
} from "../../../model-ingestion/workflows/source-management/resolve-credentials";
import { PromptNotFoundError } from "../../../../modules/prompts/prompt.schema";
import { PromptTemplateService } from "../../../../modules/prompts/prompt.service";
import { ModelMatcherBackendClient, ModelMatcherBackendError } from "../../../../modules/model-matcher-backend-client";
import { customerFacingProviderError } from "../../../../shared/provider-account-failure";
import { workflowErrorFields, workflowLog } from "../../../../shared/workflow-log";
import { ModelMatcherRepository } from "./model-matcher.repository";
import {
  isLiveRunCategory,
  MODEL_MATCHER_ACTIVE_STATUSES,
  MODEL_MATCHER_TERMINAL_STATUSES,
  MODEL_MATCHER_MAX_MODELS,
  ModelMatcherFeatureDisabledError,
  ModelMatcherInvalidStateError,
  ModelMatcherLiveCategoryUnsupportedError,
  ModelMatcherNotFoundError,
  type AddModelMatcherJudgmentInput,
  type CreateModelMatcherInput,
  type RerunModelMatcherInput,
  type ModelMatcherDocument,
  type ModelMatcherJudgment,
  type ModelMatcherJudgmentPreference,
  type ModelMatcherJudgmentStars,
  type ModelMatcherOutput,
  type ModelMatcherRun,
  type ModelMatcherSnapshotModel,
  type SetModelMatcherWinnerInput,
  type ModelMatcherShortlistStatus,
} from "./model-matcher.schema";

function modelMatcherSubmitErrorMessage(err: unknown): string {
  if (
    err instanceof ModelMatcherBackendError &&
    (err.statusCode === 404 || err.message === "not_found")
  ) {
    return "The execution service does not support Model Matcher. Restart the local execution plane and try again.";
  }
  return err instanceof Error ? err.message : "Failed to submit trial";
}

function rethrowSubmitError(err: unknown, message: string): never {
  if (err instanceof ModelMatcherBackendError && message !== err.message) {
    throw new ModelMatcherBackendError(message, err.statusCode, err.code);
  }
  throw err;
}

interface ModelMatcherContext {
  headers: Headers;
  actorId: ObjectId;
  canManageOrg?: boolean;
}

export interface ModelMatcherCreditEstimate {
  modelCount: number;
  creditsEstimated: number;
  balance: number;
  sufficient: boolean;
}

export interface SetWinnerResult {
  trial: ModelMatcherDocument;
  shortlistStatus: ModelMatcherShortlistStatus;
  evaluationId: string | null;
  winnerModelId: string | null;
}

function isTerminal(status: ModelMatcherDocument["status"]): boolean {
  return (MODEL_MATCHER_TERMINAL_STATUSES as readonly string[]).includes(status);
}

function isActive(status: ModelMatcherDocument["status"]): boolean {
  return (MODEL_MATCHER_ACTIVE_STATUSES as readonly string[]).includes(status);
}

const JUDGMENT_PREFERENCES: readonly ModelMatcherJudgmentPreference[] = [
  "left",
  "right",
  "tie",
  "both_poor",
];

function isJudgmentPreference(
  value: unknown,
): value is ModelMatcherJudgmentPreference {
  return (
    typeof value === "string" &&
    (JUDGMENT_PREFERENCES as readonly string[]).includes(value)
  );
}

function normalizeJudgmentStars(
  stars: ModelMatcherJudgmentStars | undefined,
): ModelMatcherJudgmentStars | undefined {
  if (!stars) return undefined;
  const left = normalizeStar(stars.left);
  const right = normalizeStar(stars.right);
  if (left == null && right == null) return undefined;
  return {
    ...(left != null ? { left } : {}),
    ...(right != null ? { right } : {}),
  };
}

function normalizeStar(
  value: unknown,
): 1 | 2 | 3 | 4 | 5 | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) return undefined;
  if (value < 1 || value > 5) return undefined;
  return value as 1 | 2 | 3 | 4 | 5;
}

export function serializeModelMatcher(doc: ModelMatcherDocument): Record<string, unknown> {
  const body = JSON.parse(
    JSON.stringify(doc, (_key, value) => {
      if (value instanceof ObjectId) return value.toString();
      if (value instanceof Date) return value.toISOString();
      return value;
    }),
  ) as Record<string, unknown>;
  if (typeof body.errorMessage === "string") {
    body.errorMessage = customerFacingProviderError(body.errorMessage);
  }
  sanitizeMatcherErrors(body);
  return body;
}

function sanitizeOutputError(output: unknown) {
  if (!output || typeof output !== "object" || !("error" in output)) return;
  const row = output as { error?: unknown };
  if (typeof row.error === "string") {
    row.error = customerFacingProviderError(row.error);
  }
}

function sanitizeMatcherErrors(body: Record<string, unknown>) {
  if (Array.isArray(body.outputs)) {
    for (const output of body.outputs) sanitizeOutputError(output);
  }
  if (!Array.isArray(body.runs)) return;
  for (const run of body.runs) {
    if (!run || typeof run !== "object") continue;
    const record = run as { errorMessage?: unknown; outputs?: unknown };
    if (typeof record.errorMessage === "string") {
      record.errorMessage = customerFacingProviderError(record.errorMessage);
    }
    if (Array.isArray(record.outputs)) {
      for (const output of record.outputs) sanitizeOutputError(output);
    }
  }
}

export class ModelMatcherService {
  private repo: ModelMatcherRepository;
  private scoring: ModelScoringService;
  private billing: BillingService;
  private billingRepo: BillingRepository;
  private evalRepo: EvaluationRepository;
  private auditRepo: AuditLogRepository;
  private flags: SystemConfigService;
  private registry: InferenceRegistryService;
  private modelRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
    private deps?: {
      backendClient?: ModelMatcherBackendClient;
      /** Platform jobs bypass the tenant flag. Tenant HTTP does not set this. */
      viewerIsSuperadmin?: boolean;
    },
  ) {
    this.repo = new ModelMatcherRepository(db, orgId);
    this.scoring = new ModelScoringService(db);
    this.billing = new BillingService(db, orgId);
    this.billingRepo = new BillingRepository(db, orgId);
    this.evalRepo = new EvaluationRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.flags = new SystemConfigService(db);
    this.registry = new InferenceRegistryService(db);
    this.modelRepo = new ModelRegistryRepository(db);
  }

  private get backend(): ModelMatcherBackendClient {
    return this.deps?.backendClient ?? new ModelMatcherBackendClient();
  }

  async assertEnabled(): Promise<void> {
    if (this.deps?.viewerIsSuperadmin) return;
    const enabled = await this.flags.isFeatureEnabled(this.orgId, "enableModelMatcher");
    if (!enabled) throw new ModelMatcherFeatureDisabledError();
  }

  async estimateForCategory(options: {
    categoryId: string;
    providerSlugs?: string[];
    topN?: number;
  }): Promise<ModelMatcherCreditEstimate> {
    await this.assertEnabled();
    const preview = await this.scoring.previewTopN(options);
    const modelCount = preview.models.length;
    const creditsEstimated = estimateModelMatcherCredits(modelCount);
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async estimateForCount(modelCount: number): Promise<ModelMatcherCreditEstimate> {
    await this.assertEnabled();
    if (!Number.isInteger(modelCount) || modelCount < 0 || modelCount > MODEL_MATCHER_MAX_MODELS) {
      throw new ModelMatcherInvalidStateError(
        `model count must be between 0 and ${MODEL_MATCHER_MAX_MODELS}`,
      );
    }
    const creditsEstimated = estimateModelMatcherCredits(modelCount);
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async estimateForModelMatcher(trialId: ObjectId): Promise<ModelMatcherCreditEstimate> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    const creditsEstimated = trial.creditsEstimated;
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount: trial.models.length,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async listByPreset(
    presetId: ObjectId,
    options?: { archived?: boolean },
  ): Promise<ModelMatcherDocument[]> {
    await this.assertEnabled();
    return this.repo.findByPreset(presetId, options);
  }

  async getModelMatcher(trialId: ObjectId, ctx?: ModelMatcherContext): Promise<ModelMatcherDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    if (isActive(trial.status)) {
      return this.syncFromBackend(trialId, ctx);
    }
    return trial;
  }

  async createAndRun(
    input: CreateModelMatcherInput,
    ctx: ModelMatcherContext,
  ): Promise<ModelMatcherDocument> {
    await this.assertEnabled();

    if (!isLiveRunCategory(input.categoryId)) {
      throw new ModelMatcherLiveCategoryUnsupportedError(input.categoryId);
    }

    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new ModelMatcherInvalidStateError("prompt is required");
    }

    const binding = await new PromptTemplateService(this.db, this.orgId).resolveForRun(
      input.promptTemplateId,
      prompt,
      {
        userId: ctx.actorId,
        canManageOrg: ctx.canManageOrg === true,
        headers: ctx.headers,
      },
    );

    if (!ObjectId.isValid(input.presetId)) {
      throw new ModelMatcherInvalidStateError("presetId is invalid");
    }

    const resolvedModels = await this.resolveSnapshotModels(input);
    const creditsEstimated = estimateModelMatcherCredits(resolvedModels.length);
    const now = new Date();

    const planningScenario = await this.resolvePlanningScenario(input);
    const trial = await this.repo.create({
      organizationId: this.orgId,
      teamId:
        input.teamId && input.teamId.trim() !== ""
          ? new ObjectId(input.teamId)
          : null,
      projectId: input.projectId ? new ObjectId(input.projectId) : undefined,
      presetId: new ObjectId(input.presetId),
      createdBy: ctx.actorId,
      categoryId: input.categoryId,
      providerSlugs: input.providerSlugs?.length ? input.providerSlugs : undefined,
      ...(input.name?.trim() ? { name: input.name.trim().slice(0, 100) } : {}),
      prompt,
      context: input.context?.trim() || undefined,
      ...(binding.promptTemplateId
        ? {
            promptTemplateId: binding.promptTemplateId,
            promptTemplateEdited: binding.promptTemplateEdited === true,
          }
        : {}),
      currentRunId: new ObjectId().toString(),
      models: resolvedModels,
      outputs: [],
      ...(planningScenario ? { planningScenario } : {}),
      judgments: [],
      status: "queued",
      progress: { completed: 0, total: resolvedModels.length },
      creditsEstimated,
      creditsCharged: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (creditsEstimated > 0) {
      try {
        await this.billing.deductCredits(
          creditsEstimated,
          "model_matcher",
          await this.matcherChargeOptions(trial, creditsEstimated, ctx.actorId),
          ctx,
        );
      } catch (err) {
        await this.markTrialFailed(trial._id, {
          errorMessage: err instanceof Error ? err.message : "Insufficient credits",
        });
        throw err;
      }
      await this.repo.update(trial._id, { creditsCharged: creditsEstimated, spendActorId: ctx.actorId });
    } else {
      await this.repo.update(trial._id, { spendActorId: ctx.actorId });
    }
    trial.spendActorId = ctx.actorId;

    const executionJobId = trial._id.toString();
    try {
      await this.submitTrialJob(trial, prompt, input.mockScenario);
    } catch (err) {
      const message = modelMatcherSubmitErrorMessage(err);
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      await this.markTrialFailed(trial._id, { errorMessage: message });
      throw rethrowSubmitError(err, message);
    }

    const queued = await this.repo.update(trial._id, { executionJobId });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.create",
        resourceType: "modelMatcher",
        resourceId: trial._id,
        after: {
          categoryId: input.categoryId,
          modelCount: resolvedModels.length,
          creditsEstimated,
        },
        headers: ctx.headers,
      }),
    );

    return queued ?? trial;
  }

  /**
   * Save a workspace copy of an example match, including its saved outputs.
   * Does not call a model or charge credits. A later rerun is a new attempt.
   */
  async recordExampleCopy(
    input: {
      presetId: string;
      teamId?: string | null;
      categoryId: string;
      prompt: string;
      context?: string;
      models: ModelMatcherSnapshotModel[];
      outputs: ModelMatcherOutput[];
      inferenceIds?: string[];
      runner?: "mock" | "live";
    },
    ctx: ModelMatcherContext,
  ): Promise<ModelMatcherDocument> {
    await this.assertEnabled();
    if (!isLiveRunCategory(input.categoryId)) {
      throw new ModelMatcherLiveCategoryUnsupportedError(input.categoryId);
    }
    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new ModelMatcherInvalidStateError("prompt is required");
    }
    if (!ObjectId.isValid(input.presetId)) {
      throw new ModelMatcherInvalidStateError("presetId is invalid");
    }

    const models = input.models.length
      ? input.models.slice(0, MODEL_MATCHER_MAX_MODELS)
      : await this.resolveSnapshotModels({
          categoryId: input.categoryId,
          inferenceIds: input.inferenceIds,
        });
    if (models.length === 0) {
      throw new ModelMatcherInvalidStateError("This example has no models.");
    }
    const allowed = new Set(models.map((model) => model.inferenceId));
    const outputs = input.outputs.filter((output) => allowed.has(output.inferenceId));
    const now = new Date();
    const trial = await this.repo.create({
      organizationId: this.orgId,
      teamId:
        input.teamId && input.teamId.trim() !== ""
          ? new ObjectId(input.teamId)
          : null,
      presetId: new ObjectId(input.presetId),
      createdBy: ctx.actorId,
      categoryId: input.categoryId,
      prompt,
      context: input.context?.trim() || undefined,
      currentRunId: new ObjectId().toString(),
      models,
      outputs,
      ...(input.runner ? { runner: input.runner } : {}),
      judgments: [],
      status: "completed",
      progress: { completed: models.length, total: models.length },
      creditsEstimated: estimateModelMatcherCredits(models.length),
      creditsCharged: 0,
      startedAt: now,
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.create",
        resourceType: "modelMatcher",
        resourceId: trial._id,
        after: {
          categoryId: input.categoryId,
          modelCount: models.length,
          copiedExample: true,
        },
        headers: ctx.headers,
      }),
    );
    return trial;
  }

  /**
   * Run a finished match again on the same record.
   * The finished attempt is kept, including its models and outputs.
   * Pass inferenceIds to run a different set of models. The winner stays on
   * the run it was chosen from.
   */
  async rerun(
    trialId: ObjectId,
    input: RerunModelMatcherInput,
    ctx: ModelMatcherContext,
  ): Promise<ModelMatcherDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    if (!isTerminal(trial.status)) {
      throw new ModelMatcherInvalidStateError("This match is already running");
    }

    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new ModelMatcherInvalidStateError("prompt is required");
    }

    const archivedRun = this.snapshotFinishedRun(trial);
    if (input.inferenceIds && input.inferenceIds.length === 0) {
      throw new ModelMatcherInvalidStateError("Select at least one model.");
    }
    const nextModels = input.inferenceIds
      ? await this.resolveSnapshotModels({
          categoryId: trial.categoryId,
          inferenceIds: input.inferenceIds,
        })
      : trial.models;
    const modelsChanged = nextModels !== trial.models;
    const previousModels = trial.models;
    const previousRoutes = trial.billingRoutes;
    const previousRunner = trial.runner;
    trial.models = nextModels;

    const winnerPinnedToCurrent =
      Boolean(trial.winnerInferenceId) &&
      (!trial.winnerRunId || trial.winnerRunId === archivedRun.id);

    const promptTemplateEdited = await this.promptEditedFlag(trial, prompt, ctx);
    const creditsEstimated = estimateModelMatcherCredits(nextModels.length);
    if (creditsEstimated > 0) {
      try {
        await this.billing.deductCredits(
          creditsEstimated,
          "model_matcher",
          await this.matcherChargeOptions(trial, creditsEstimated, ctx.actorId),
          ctx,
        );
      } catch (err) {
        trial.models = previousModels;
        if (trial.status !== "completed") {
          await this.markTrialFailed(trial._id, {
            errorMessage: err instanceof Error ? err.message : "Insufficient credits",
          });
        }
        throw err;
      }
    }

    trial.spendActorId = ctx.actorId;
    await this.repo.update(trial._id, { spendActorId: ctx.actorId });

    try {
      await this.submitTrialJob(trial, prompt, input.mockScenario);
    } catch (err) {
      const message = modelMatcherSubmitErrorMessage(err);
      trial.models = previousModels;
      trial.billingRoutes = previousRoutes;
      trial.runner = previousRunner;
      if (modelsChanged) {
        await this.repo.update(trial._id, {
          ...(previousRoutes ? { billingRoutes: previousRoutes } : {}),
          ...(previousRunner ? { runner: previousRunner } : {}),
        });
      }
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      if (trial.status !== "completed") {
        await this.markTrialFailed(trial._id, { errorMessage: message });
      }
      throw rethrowSubmitError(err, message);
    }

    const queued = await this.repo.resetForRerun(trial._id, {
      prompt,
      ...(promptTemplateEdited != null ? { promptTemplateEdited } : {}),
      creditsEstimated,
      creditsCharged: creditsEstimated,
      executionJobId: trial._id.toString(),
      models: nextModels,
      currentRunId: new ObjectId().toString(),
      archivedRun,
      ...(winnerPinnedToCurrent ? { winnerRunId: archivedRun.id } : {}),
    });
    if (!queued) {
      trial.models = previousModels;
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      throw new ModelMatcherInvalidStateError("This match is already running");
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.rerun",
        resourceType: "modelMatcher",
        resourceId: trial._id,
        after: {
          previousStatus: trial.status,
          promptChanged: prompt !== archivedRun.prompt.trim(),
          modelsChanged,
          modelCount: nextModels.length,
          creditsEstimated,
        },
        headers: ctx.headers,
      }),
    );

    return queued;
  }

  private async resolveSnapshotModels(input: {
    categoryId: string;
    providerSlugs?: string[];
    topN?: number;
    inferenceIds?: string[];
  }): Promise<ModelMatcherSnapshotModel[]> {
    let resolvedModels;
    try {
      if (input.inferenceIds?.length) {
        resolvedModels = await this.scoring.resolveSelectedModels({
          categoryId: input.categoryId,
          inferenceIds: input.inferenceIds,
          maxModels: MODEL_MATCHER_MAX_MODELS,
        });
      } else {
        const preview = await this.scoring.previewTopN({
          categoryId: input.categoryId,
          providerSlugs: input.providerSlugs,
          topN: input.topN,
        });
        if (preview.models.length === 0) {
          throw new ModelMatcherInvalidStateError(
            preview.warning ?? "No active models match this category and provider filter.",
          );
        }
        resolvedModels = preview.models;
      }
    } catch (err) {
      if (err instanceof ScoringProfileValidationError || err instanceof ModelMatcherInvalidStateError) {
        throw err instanceof ModelMatcherInvalidStateError
          ? err
          : new ModelMatcherInvalidStateError(err.message);
      }
      throw err;
    }

    const activePolicies = await new CompliancePolicyRepository(
      this.db,
      this.orgId,
    ).list(true);
    const hasActivePolicies = activePolicies.length > 0 &&
      (await getComplianceAccess(this.db, this.orgId)).policiesEnabled;
    if (hasActivePolicies) {
      const resolvedCatalog = await this.registry.resolveCatalogModelIds(
        resolvedModels.map((model) => model.inferenceId),
      );
      const catalogModels = await this.modelRepo.findModelsByIds(
        resolvedCatalog.modelIds.map((id) => new ObjectId(id)),
      );
      const compliant = await new ComplianceService(
        this.db,
        this.orgId,
      ).filterModels(catalogModels);
      const allowedIds = new Set(compliant.allowed.map((model) => model._id.toString()));
      resolvedModels = resolvedModels.filter((model) => {
        const id = resolvedCatalog.byInferenceId[model.inferenceId];
        return id != null && allowedIds.has(id);
      });
      if (resolvedModels.length === 0) {
        throw new ModelMatcherInvalidStateError(
          "No models satisfy the organization compliance policy",
        );
      }
    }

    return resolvedModels.map((model) => ({
      inferenceId: model.inferenceId,
      displayName: model.displayName,
      providerSlug: model.providerSlug,
      rank: model.rank,
      finalScore: model.finalScore,
    }));
  }

  private snapshotFinishedRun(trial: ModelMatcherDocument): ModelMatcherRun {
    if (trial.status !== "completed" && trial.status !== "failed" && trial.status !== "cancelled") {
      throw new ModelMatcherInvalidStateError("This match is already running");
    }
    return {
      id: trial.currentRunId ?? new ObjectId().toString(),
      prompt: trial.prompt,
      models: trial.models.map((model) => ({ ...model })),
      outputs: trial.outputs.map((output) => ({ ...output })),
      status: trial.status,
      ...(trial.runner ? { runner: trial.runner } : {}),
      ...(trial.errorMessage ? { errorMessage: trial.errorMessage } : {}),
      ...(trial.startedAt ? { startedAt: trial.startedAt } : {}),
      ...(trial.completedAt ? { completedAt: trial.completedAt } : {}),
      createdAt: trial.startedAt ?? trial.createdAt,
    };
  }

  async syncFromBackend(
    trialId: ObjectId,
    ctx?: ModelMatcherContext,
  ): Promise<ModelMatcherDocument> {
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    if (isTerminal(trial.status) && (trial.status !== "completed" || trial.outputs.length > 0)) {
      return trial;
    }

    const jobId = trial.executionJobId ?? trial._id.toString();
    let remote;
    try {
      remote = await this.backend.getStatus(jobId);
    } catch (err) {
      if (err instanceof ModelMatcherBackendError && err.statusCode === 404) {
        const updated = await this.markTrialFailed(trialId, {
          errorMessage: "Trial job not found on execution plane",
        });
        await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);
        return updated ?? trial;
      }
      throw err;
    }

    const total = trial.progress.total;
    const completedUnits =
      remote.progress != null && total > 0
        ? Math.min(total, Math.round(remote.progress * total))
        : trial.progress.completed;
    const progress = { completed: completedUnits, total };

    if (remote.status === "running" || remote.status === "queued") {
      return (
        (await this.repo.setStatus(trialId, remote.status, {
          progress,
          startedAt:
            remote.status === "running" && !trial.startedAt ? new Date() : trial.startedAt,
          errorMessage: customerFacingProviderError(remote.error_message),
        })) ?? trial
      );
    }

    if (remote.status === "failed" || remote.status === "cancelled") {
      const updated =
        remote.status === "failed"
          ? await this.markTrialFailed(trialId, {
              progress,
              errorMessage: customerFacingProviderError(remote.error_message),
            })
          : await this.repo.setStatus(trialId, remote.status, {
              progress,
              errorMessage: customerFacingProviderError(remote.error_message),
            });
      await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);
      return updated ?? trial;
    }

    if (remote.status === "completed") {
      const results = await this.backend.getResults(jobId);
      const outputs = await this.addOutputEconomics(trial, results.outputs.map((row) => {
        const usage = providerUsageFromWire(row.usage);
        const assets = row.assets?.map((asset) => ({
          kind: asset.kind,
          url: asset.url,
          ...(asset.mime_type ? { mimeType: asset.mime_type } : {}),
          ...(asset.alt ? { alt: asset.alt } : {}),
          ...(asset.poster_url ? { posterUrl: asset.poster_url } : {}),
        }));
        return {
          inferenceId: row.inference_id,
          text: row.text,
          ...(assets && assets.length > 0 ? { assets } : {}),
          latencyMs: row.latency_ms,
          tokenCount: row.token_count ?? usage?.totalTokens,
          ...(usage?.promptTokens != null ? { inputTokenCount: usage.promptTokens } : {}),
          ...(usage?.completionTokens != null ? { outputTokenCount: usage.completionTokens } : {}),
          ...(usage ? { usage } : {}),
          error: customerFacingProviderError(row.error),
        };
      }));
      const updated = await this.repo.setStatus(trialId, "completed", {
        outputs,
        progress: { completed: total, total },
        errorMessage: customerFacingProviderError(results.error_message),
      });
      await this.recordMatcherProviderCosts(trial, outputs);
      void ctx;
      return updated ?? trial;
    }

    return trial;
  }

  private async resolvePlanningScenario(
    input: CreateModelMatcherInput,
  ): Promise<NamedPlanningScenario | undefined> {
    if (input.inlineScenario) {
      validateWorkloadScenario(input.inlineScenario.scenario);
      const name = input.inlineScenario.name.trim();
      if (!name) throw new ModelMatcherInvalidStateError("inlineScenario.name is required");
      return { name, scenario: input.inlineScenario.scenario, source: "inline" };
    }
    const profile = await new WorkloadProfileService(this.db, this.orgId).getEffective({
      teamId: input.teamId ?? undefined,
      workspaceId: input.presetId,
    });
    if (!profile) {
      if (input.workloadProfile) {
        throw new ModelMatcherInvalidStateError("No effective workload profile was found");
      }
      return undefined;
    }
    const key = input.workloadProfile?.scenario ?? "base";
    const scenario = profile.scenarios[key];
    if (!scenario) {
      throw new ModelMatcherInvalidStateError(`Workload profile has no ${key} scenario`);
    }
    return {
      name: `${profile.name} — ${key}`,
      scenario,
      source: "workload_profile",
      workloadProfileId: profile._id.toString(),
    };
  }

  private async addOutputEconomics(
    trial: ModelMatcherDocument,
    outputs: ModelMatcherOutput[],
  ): Promise<ModelMatcherOutput[]> {
    const resolved = await this.registry.resolveCatalogModelIds(
      outputs.map((output) => output.inferenceId),
    );
    const models = await this.modelRepo.findModelsByIds(
      resolved.modelIds.map((id) => new ObjectId(id)),
    );
    if (trial.planningScenario?.source === "workload_profile") {
      const workloadService = new WorkloadProfileService(this.db, this.orgId);
      const profile = await workloadService.getEffective({
        teamId: trial.teamId?.toString(),
        workspaceId: trial.presetId.toString(),
      });
      if (
        profile &&
        profile._id.toString() === trial.planningScenario.workloadProfileId
      ) {
        await Promise.all(
          models.map((model) =>
            workloadService.capturePricingSnapshot(profile, model),
          ),
        );
      }
    }
    const byId = new Map(models.map((model) => [model._id.toString(), model]));
    return outputs.map((output) => {
      const modelId = resolved.byInferenceId[output.inferenceId];
      const model = modelId ? byId.get(modelId) : undefined;
      if (!model || output.tokenCount == null) return output;
      const inputTokens = output.inputTokenCount ?? output.tokenCount / 2;
      const outputTokens = output.outputTokenCount ?? output.tokenCount / 2;
      const observedProjection = projectCost(
        {
          requestsPerPeriod: 1,
          requestPeriod: "month",
          inputTokensPerRequest: inputTokens,
          outputTokensPerRequest: outputTokens,
          daysPerMonth: 30,
        },
        {
          inputUsdPer1kTokens: model.pricing.input1kTokens,
          outputUsdPer1kTokens: model.pricing.output1kTokens,
          currency: model.pricing.currency,
        },
        { assumptions: output.inputTokenCount == null
          ? ["Aggregate token count is assumed to be split 50/50 between input and output."]
          : [] },
      );
      const observedCost = observedProjection.projectedCostPerRequestUsd;
      const projection = trial.planningScenario
        ? projectCost(
            trial.planningScenario.scenario,
            {
              inputUsdPer1kTokens: model.pricing.input1kTokens,
              outputUsdPer1kTokens: model.pricing.output1kTokens,
              currency: model.pricing.currency,
            },
            { assumptions: [trial.planningScenario.name] },
          )
        : undefined;
      return {
        ...output,
        ...(observedCost == null
          ? {}
          : { observedTestRunCostUsd: observedTestRunCost(observedCost).observedTestRunCostUsd }),
        ...(projection ? { costProjection: projection } : {}),
        ...(output.inputTokenCount == null
          ? { tokenCostAssumption: "Aggregate tokens assumed 50% input / 50% output." }
          : {}),
      };
    });
  }

  async cancelModelMatcher(trialId: ObjectId, ctx: ModelMatcherContext): Promise<ModelMatcherDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    if (isTerminal(trial.status)) {
      throw new ModelMatcherInvalidStateError(`Cannot cancel a ${trial.status} trial`);
    }

    const jobId = trial.executionJobId ?? trial._id.toString();
    try {
      await this.backend.cancelJob(jobId);
    } catch {
      // best-effort
    }

    const updated = await this.repo.setStatus(trialId, "cancelled");
    await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.cancel",
        resourceType: "modelMatcher",
        resourceId: trialId,
        before: { status: trial.status },
        after: { status: "cancelled" },
        headers: ctx.headers,
      }),
    );

    return updated ?? trial;
  }

  async setArchived(
    trialId: ObjectId,
    archived: boolean,
    ctx: ModelMatcherContext,
  ): Promise<ModelMatcherDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    const alreadyArchived = trial.archivedAt instanceof Date;
    if (archived === alreadyArchived) return trial;

    const updated = await this.repo.setArchived(trialId, archived);
    if (!updated) throw new ModelMatcherNotFoundError(trialId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: archived ? "modelmatcher.archive" : "modelmatcher.restore",
        resourceType: "modelMatcher",
        resourceId: trialId,
        before: { archivedAt: trial.archivedAt?.toISOString() ?? null },
        after: { archivedAt: updated.archivedAt?.toISOString() ?? null },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async deleteModelMatcher(trialId: ObjectId, ctx: ModelMatcherContext): Promise<void> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());

    if (isActive(trial.status)) {
      await this.cancelModelMatcher(trialId, ctx);
    }

    const deleted = await this.repo.deleteById(trialId);
    if (!deleted) throw new ModelMatcherNotFoundError(trialId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.delete",
        resourceType: "modelMatcher",
        resourceId: trialId,
        before: {
          status: trial.status,
          presetId: trial.presetId.toString(),
        },
        after: null,
        headers: ctx.headers,
      }),
    );
  }

  async addJudgment(
    trialId: ObjectId,
    input: AddModelMatcherJudgmentInput,
    ctx: ModelMatcherContext,
  ): Promise<ModelMatcherDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());
    if (trial.status !== "completed") {
      throw new ModelMatcherInvalidStateError(
        "Judgments can only be recorded on a completed trial",
      );
    }

    const leftInferenceId = input.leftInferenceId.trim();
    const rightInferenceId = input.rightInferenceId.trim();
    if (!leftInferenceId || !rightInferenceId) {
      throw new ModelMatcherInvalidStateError(
        "leftInferenceId and rightInferenceId are required",
      );
    }
    if (leftInferenceId === rightInferenceId) {
      throw new ModelMatcherInvalidStateError(
        "Cannot compare a model to itself",
      );
    }

    const preference = input.preference;
    if (!isJudgmentPreference(preference)) {
      throw new ModelMatcherInvalidStateError("preference is invalid");
    }

    const rater = input.rater ?? "user";
    if (rater !== "user" && rater !== "llm_judge") {
      throw new ModelMatcherInvalidStateError("rater is invalid");
    }

    this.assertSuccessfulOutput(trial, leftInferenceId);
    this.assertSuccessfulOutput(trial, rightInferenceId);

    const stars = normalizeJudgmentStars(input.stars);
    const judgment: ModelMatcherJudgment = {
      id: new ObjectId().toString(),
      leftInferenceId,
      rightInferenceId,
      preference,
      ...(stars ? { stars } : {}),
      rater,
      createdAt: new Date(),
      createdBy: ctx.actorId,
    };

    const judgments = [...(trial.judgments ?? []), judgment];
    const updated = await this.repo.update(trialId, { judgments });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.judgment",
        resourceType: "modelMatcher",
        resourceId: trialId,
        after: {
          judgmentId: judgment.id,
          leftInferenceId,
          rightInferenceId,
          preference,
          rater,
        },
        headers: ctx.headers,
      }),
    );

    return updated ?? { ...trial, judgments };
  }

  async setWinner(
    trialId: ObjectId,
    input: SetModelMatcherWinnerInput,
    ctx: ModelMatcherContext,
  ): Promise<SetWinnerResult> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new ModelMatcherNotFoundError(trialId.toString());

    const inferenceId = input.inferenceId.trim();
    const located = this.locateWinnerRun(trial, inferenceId, input.runId);

    const resolved = await this.registry.resolveCatalogModelIds([inferenceId]);
    const winnerModelId = resolved.byInferenceId[inferenceId] ?? null;

    let shortlistStatus: ModelMatcherShortlistStatus = winnerModelId
      ? "winner_recorded"
      : "unresolved";
    let evaluationId: string | null = null;

    if (winnerModelId) {
      const evaluation = await this.resolveShortlistTarget(trial, input.evaluationId);
      if (evaluation) {
        evaluationId = evaluation._id.toString();
        const existingShort = (evaluation.shortlistedModelIds ?? []).map(String);
        const existingModels = (evaluation.modelIds ?? []).map((id) => id.toString());
        if (!existingShort.includes(winnerModelId) || !existingModels.includes(winnerModelId)) {
          await this.evalRepo.update(evaluation._id, {
            shortlistedModelIds: [...new Set([...existingShort, winnerModelId])],
            modelIds: [...new Set([...existingModels, winnerModelId])],
          });
        }
        shortlistStatus = "appended";
      }
    }

    const updated = await this.repo.update(trialId, {
      winnerInferenceId: inferenceId,
      winnerModelId: winnerModelId ?? undefined,
      ...(located.runId ? { winnerRunId: located.runId } : {}),
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelmatcher.winner",
        resourceType: "modelMatcher",
        resourceId: trialId,
        after: {
          winnerInferenceId: inferenceId,
          winnerRunId: located.runId,
          winnerModelId,
          shortlistStatus,
          evaluationId,
        },
        headers: ctx.headers,
      }),
    );

    return {
      trial: updated ?? trial,
      shortlistStatus,
      evaluationId,
      winnerModelId,
    };
  }

  private locateWinnerRun(
    trial: ModelMatcherDocument,
    inferenceId: string,
    runId?: string,
  ): { runId?: string } {
    const requested = runId?.trim() || undefined;
    const archived = requested ? trial.runs?.find((run) => run.id === requested) : undefined;
    const useCurrent = !requested || requested === trial.currentRunId;
    if (requested && !useCurrent && !archived) {
      throw new ModelMatcherInvalidStateError(`Run "${requested}" was not part of this match`);
    }
    const models = useCurrent ? trial.models : archived!.models;
    const outputs = useCurrent ? trial.outputs : archived!.outputs;
    const status = useCurrent ? trial.status : archived!.status;
    if (status !== "completed") {
      throw new ModelMatcherInvalidStateError("Winner can only be set on a completed run");
    }
    if (!models.some((model) => model.inferenceId === inferenceId)) {
      throw new ModelMatcherInvalidStateError(
        `Model "${inferenceId}" was not part of this run`,
      );
    }
    const output = outputs.find((row) => row.inferenceId === inferenceId);
    if (!output?.text || output.error) {
      throw new ModelMatcherInvalidStateError(
        `Model "${inferenceId}" did not produce a successful output`,
      );
    }
    return { runId: useCurrent ? trial.currentRunId : archived!.id };
  }

  private assertSuccessfulOutput(
    trial: ModelMatcherDocument,
    inferenceId: string,
  ): void {
    if (!trial.models.some((m) => m.inferenceId === inferenceId)) {
      throw new ModelMatcherInvalidStateError(
        `Model "${inferenceId}" was not part of this trial`,
      );
    }
    const output = trial.outputs.find((row) => row.inferenceId === inferenceId);
    if (!output?.text || output.error) {
      throw new ModelMatcherInvalidStateError(
        `Model "${inferenceId}" did not produce a successful output`,
      );
    }
  }

  private async resolveShortlistTarget(
    trial: ModelMatcherDocument,
    evaluationId?: string,
  ) {
    if (evaluationId) {
      if (!ObjectId.isValid(evaluationId)) {
        throw new ModelMatcherInvalidStateError("evaluationId is invalid");
      }
      const evaluation = await this.evalRepo.findById(new ObjectId(evaluationId));
      if (!evaluation) {
        throw new ModelMatcherInvalidStateError("Evaluation not found");
      }
      if (evaluation.presetId?.toString() !== trial.presetId.toString()) {
        throw new ModelMatcherInvalidStateError(
          "Evaluation does not belong to this workspace",
        );
      }
      return evaluation;
    }

    const definitions = await this.evalRepo.findDefinitionsByPreset(
      trial.presetId,
      "draft",
    );
    return definitions[0] ?? null;
  }

  private async promptEditedFlag(
    trial: ModelMatcherDocument,
    prompt: string,
    ctx: ModelMatcherContext,
  ): Promise<boolean | undefined> {
    if (!trial.promptTemplateId) return undefined;
    try {
      const binding = await new PromptTemplateService(this.db, this.orgId).resolveForRun(
        trial.promptTemplateId.toString(),
        prompt,
        {
          userId: ctx.actorId,
          canManageOrg: ctx.canManageOrg === true,
          headers: ctx.headers,
        },
      );
      return binding.promptTemplateEdited === true;
    } catch (err) {
      if (!(err instanceof PromptNotFoundError)) throw err;
      return prompt !== trial.prompt.trim() || trial.promptTemplateEdited === true;
    }
  }

  private async submitTrialJob(
    trial: ModelMatcherDocument,
    prompt: string,
    mockScenario?: string,
  ): Promise<void> {
    const credentialCache = new Map<
      string,
      Awaited<ReturnType<typeof resolveInferenceCredentials>>
    >();
    const modelsWithCredentials = [];
    const billingRoutes: NonNullable<ModelMatcherDocument["billingRoutes"]> = [];
    for (const model of trial.models) {
      let resolved = credentialCache.get(model.providerSlug);
      if (resolved === undefined) {
        resolved = await resolveInferenceCredentials(this.db, model.providerSlug);
        credentialCache.set(model.providerSlug, resolved);
      }
      billingRoutes.push({
        inferenceId: model.inferenceId,
        billingProvider: resolved?.adapter ?? "unknown",
        ...(resolved?.connectionId ? { connectionId: resolved.connectionId } : {}),
      });
      modelsWithCredentials.push({
        inference_id: model.inferenceId,
        display_name: model.displayName,
        provider_slug: model.providerSlug,
        ...toInferenceCredentialWire(resolved),
        ...(trial.categoryId === "text-to-image"
          ? { output_modalities: ["image"] as const }
          : {}),
      });
    }
    trial.billingRoutes = billingRoutes;
    const runner = mockScenario ? "mock" : "live";
    trial.runner = runner;
    await this.repo.update(trial._id, { billingRoutes, runner });
    const log = workflowLog("model_matcher", {
      step: "service.submitTrialJob",
      orgId: this.orgId.toString(),
      jobId: trial._id.toString(),
    });
    log.info(
      { modelCount: trial.models.length, runner, promptChars: prompt.length },
      "submitting model matcher job",
    );
    try {
      await this.backend.submitJob({
        job_id: trial._id.toString(),
        organization_id: this.orgId.toString(),
        prompt,
        ...(trial.context ? { context: trial.context } : {}),
        models: modelsWithCredentials,
        ...(mockScenario ? { metadata: { mock_scenario: mockScenario } } : {}),
      });
    } catch (err) {
      log.error(workflowErrorFields(err), "model matcher submit failed");
      throw err;
    }
    log.info("model matcher job submitted");
  }

  private async refundCreditsIfNeeded(
    trialId: ObjectId,
    amount: number,
  ): Promise<void> {
    if (amount <= 0) return;
    const referenceId = trialId.toString();
    const [charges, refunds] = await Promise.all([
      this.billingRepo.getUsageHistory({
        referenceId,
        reason: "model_matcher",
        limit: 100,
      }),
      this.billingRepo.getUsageHistory({
        referenceId,
        reason: "refund",
        limit: 100,
      }),
    ]);
    const charged = charges.reduce((sum, row) => sum + Math.abs(row.amount), 0);
    const refunded = refunds.reduce((sum, row) => sum + Math.abs(row.amount), 0);
    const outstanding = charged - refunded;
    if (outstanding <= 0) return;
    const refundAmount = Math.min(amount, outstanding);
    const charge = selectChargeToReverse(charges, refunds);
    await this.billingRepo.addCredits(
      refundAmount,
      "refund",
      charge
        ? refundLedgerOptions(charge, refundAmount, { referenceId })
        : { referenceId },
    );
  }

  private async recordMatcherProviderCosts(
    trial: ModelMatcherDocument,
    outputs: ModelMatcherDocument["outputs"],
  ): Promise<void> {
    const writes = outputs.flatMap((output) => {
      const cost = output.usage?.costUsd;
      if (typeof cost !== "number" || !Number.isFinite(cost)) return [];
      const route = trial.billingRoutes?.find((item) => item.inferenceId === output.inferenceId);
      const model = trial.models.find((item) => item.inferenceId === output.inferenceId);
      return [
        {
          sourceKey: `model_matcher:${trial._id.toString()}:${output.inferenceId}`,
          organizationId: this.orgId,
          createdBy: trial.spendActorId ?? trial.createdBy,
          activityId: trial._id.toString(),
          reason: "model_matcher" as const,
          billingProvider: route?.billingProvider ?? "unknown",
          ...(route?.connectionId ? { connectionId: route.connectionId } : {}),
          modelId: output.inferenceId,
          displayName: model?.displayName || output.inferenceId,
          providerCostUsd: cost,
          ...(output.usage?.generationId ? { generationId: output.usage.generationId } : {}),
          ...(output.usage?.provider ? { servingProvider: output.usage.provider } : {}),
        },
      ];
    });
    await recordProviderCosts(this.db, writes);
  }

  private async matcherChargeOptions(
    trial: ModelMatcherDocument,
    credits: number,
    actorId: ObjectId,
  ): Promise<CreditLedgerWriteOptions> {
    const rates = await loadInferenceRateSnapshots(
      this.db,
      trial.models.map((model) => model.inferenceId),
    );
    const lines = buildEqualModelLines(
      -credits,
      trial.models.map((model) => {
        const pricing = rates.get(model.inferenceId);
        return {
          inferenceId: model.inferenceId,
          displayName: model.displayName,
          providerSlug: model.providerSlug,
          sampleCount: 1,
          unitCredits: CREDIT_COSTS.modelMatcherRun,
          rateSource: "charge_time" as const,
          ...(pricing
            ? {
                input1kTokens: pricing.input1kTokens,
                output1kTokens: pricing.output1kTokens,
                currency: pricing.currency,
              }
            : {}),
        };
      }),
    );
    return {
      referenceId: trial._id.toString(),
      attribution: {
        activityId: trial._id.toString(),
        teamId: trial.teamId,
        projectId: trial.projectId ?? null,
        workspaceId: trial.presetId,
        createdBy: actorId,
        ...(lines.length > 0 ? { models: lines } : {}),
      },
    };
  }

  private async markTrialFailed(
    trialId: ObjectId,
    extra: Partial<ModelMatcherDocument>,
  ): Promise<ModelMatcherDocument | null> {
    const current = await this.repo.findById(trialId);
    const updated = await this.repo.setStatus(trialId, "failed", extra);
    if (current?.status === "failed") return updated;
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: null, type: "system" },
        action: "modelmatcher.failed",
        resourceType: "modelMatcher",
        resourceId: trialId,
        after: { status: "failed" },
        headers: new Headers(),
      }),
    );
    return updated;
  }
}

export { InsufficientCreditsError };

function validateWorkloadScenario(scenario: WorkloadScenario): void {
  if (!scenario || !["day", "month"].includes(scenario.requestPeriod)) {
    throw new ModelMatcherInvalidStateError("inlineScenario.requestPeriod must be day or month");
  }
  for (const key of [
    "requestsPerPeriod",
    "inputTokensPerRequest",
    "outputTokensPerRequest",
    "daysPerMonth",
  ] as const) {
    if (!Number.isFinite(scenario[key]) || scenario[key] < 0) {
      throw new ModelMatcherInvalidStateError(`inlineScenario.${key} must be non-negative`);
    }
  }
  if (scenario.daysPerMonth < 1 || scenario.daysPerMonth > 31) {
    throw new ModelMatcherInvalidStateError("inlineScenario.daysPerMonth must be between 1 and 31");
  }
}
