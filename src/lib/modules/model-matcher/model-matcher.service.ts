import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { BillingRepository } from "../billing/billing.repository";
import { BillingService } from "../billing/billing.service";
import { InsufficientCreditsError } from "../billing/billing.schema";
import { estimateModelMatcherCredits } from "../billing/credit-costs";
import { EvaluationRepository } from "../evaluations/evaluation.repository";
import { InferenceRegistryService } from "../model-registry/inference-registry.service";
import { ModelScoringService } from "../model-scoring/model-scoring.service";
import { ScoringProfileValidationError } from "../model-scoring/model-scoring.schema";
import { SystemConfigService } from "../system-config/system-config.service";
import { ModelMatcherBackendClient, ModelMatcherBackendError } from "../model-matcher-backend-client";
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
  type ModelMatcherDocument,
  type ModelMatcherJudgment,
  type ModelMatcherJudgmentPreference,
  type ModelMatcherJudgmentStars,
  type ModelMatcherOutput,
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

interface ModelMatcherContext {
  headers: Headers;
  actorId: ObjectId;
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
  return JSON.parse(
    JSON.stringify(doc, (_key, value) => {
      if (value instanceof ObjectId) return value.toString();
      if (value instanceof Date) return value.toISOString();
      return value;
    }),
  ) as Record<string, unknown>;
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

  constructor(
    private db: Db,
    private orgId: ObjectId,
    private deps?: { backendClient?: ModelMatcherBackendClient },
  ) {
    this.repo = new ModelMatcherRepository(db, orgId);
    this.scoring = new ModelScoringService(db);
    this.billing = new BillingService(db, orgId);
    this.billingRepo = new BillingRepository(db, orgId);
    this.evalRepo = new EvaluationRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.flags = new SystemConfigService(db);
    this.registry = new InferenceRegistryService(db);
  }

  private get backend(): ModelMatcherBackendClient {
    return this.deps?.backendClient ?? new ModelMatcherBackendClient();
  }

  async assertEnabled(): Promise<void> {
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

  async listByPreset(presetId: ObjectId): Promise<ModelMatcherDocument[]> {
    await this.assertEnabled();
    return this.repo.findByPreset(presetId);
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

    if (!ObjectId.isValid(input.presetId)) {
      throw new ModelMatcherInvalidStateError("presetId is invalid");
    }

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

    const creditsEstimated = estimateModelMatcherCredits(resolvedModels.length);
    const now = new Date();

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
      prompt,
      context: input.context?.trim() || undefined,
      models: resolvedModels.map((m) => ({
        inferenceId: m.inferenceId,
        displayName: m.displayName,
        providerSlug: m.providerSlug,
        rank: m.rank,
        finalScore: m.finalScore,
      })),
      outputs: [],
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
          { referenceId: trial._id.toString() },
          ctx,
        );
      } catch (err) {
        await this.repo.setStatus(trial._id, "failed", {
          errorMessage: err instanceof Error ? err.message : "Insufficient credits",
        });
        throw err;
      }
      await this.repo.update(trial._id, { creditsCharged: creditsEstimated });
    }

    const executionJobId = trial._id.toString();
    try {
      await this.backend.submitJob({
        job_id: executionJobId,
        organization_id: this.orgId.toString(),
        prompt,
        ...(trial.context ? { context: trial.context } : {}),
        models: trial.models.map((m) => ({
          inference_id: m.inferenceId,
          display_name: m.displayName,
          provider_slug: m.providerSlug,
        })),
        ...(input.mockScenario
          ? { metadata: { mock_scenario: input.mockScenario } }
          : {}),
      });
    } catch (err) {
      const message = modelMatcherSubmitErrorMessage(err);
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      await this.repo.setStatus(trial._id, "failed", {
        errorMessage: message,
      });
      if (
        err instanceof ModelMatcherBackendError &&
        message !== err.message
      ) {
        throw new ModelMatcherBackendError(message, err.statusCode, err.code);
      }
      throw err;
    }

    const queued = await this.repo.update(trial._id, { executionJobId });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelMatcher.create",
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
        const updated = await this.repo.setStatus(trialId, "failed", {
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
          errorMessage: remote.error_message,
        })) ?? trial
      );
    }

    if (remote.status === "failed" || remote.status === "cancelled") {
      const updated = await this.repo.setStatus(trialId, remote.status, {
        progress,
        errorMessage: remote.error_message,
      });
      await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);
      return updated ?? trial;
    }

    if (remote.status === "completed") {
      const results = await this.backend.getResults(jobId);
      const outputs: ModelMatcherOutput[] = results.outputs.map((row) => ({
        inferenceId: row.inference_id,
        text: row.text,
        latencyMs: row.latency_ms,
        tokenCount: row.token_count,
        error: row.error,
      }));
      const updated = await this.repo.setStatus(trialId, "completed", {
        outputs,
        progress: { completed: total, total },
        errorMessage: results.error_message,
      });
      void ctx;
      return updated ?? trial;
    }

    return trial;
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
        action: "modelMatcher.cancel",
        resourceType: "modelMatcher",
        resourceId: trialId,
        before: { status: trial.status },
        after: { status: "cancelled" },
        headers: ctx.headers,
      }),
    );

    return updated ?? trial;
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
        action: "modelMatcher.judgment",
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
    if (trial.status !== "completed") {
      throw new ModelMatcherInvalidStateError("Winner can only be set on a completed trial");
    }

    const inferenceId = input.inferenceId.trim();
    this.assertSuccessfulOutput(trial, inferenceId);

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
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "modelMatcher.winner",
        resourceType: "modelMatcher",
        resourceId: trialId,
        after: {
          winnerInferenceId: inferenceId,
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

  private async refundCreditsIfNeeded(
    trialId: ObjectId,
    amount: number,
  ): Promise<void> {
    if (amount <= 0) return;
    const referenceId = trialId.toString();
    const refunds = await this.billingRepo.getUsageHistory({
      referenceId,
      reason: "refund",
    });
    if (refunds.length > 0) return;

    const charges = await this.billingRepo.getUsageHistory({
      referenceId,
      reason: "model_matcher",
    });
    if (charges.length === 0) return;

    await this.billingRepo.addCredits(amount, "refund", { referenceId });
  }
}

export { InsufficientCreditsError };
