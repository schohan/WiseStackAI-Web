import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { BillingRepository } from "../billing/billing.repository";
import { BillingService } from "../billing/billing.service";
import { InsufficientCreditsError } from "../billing/billing.schema";
import { estimateTrialCredits } from "../billing/credit-costs";
import { EvaluationRepository } from "../evaluations/evaluation.repository";
import { InferenceRegistryService } from "../model-registry/inference-registry.service";
import { ModelScoringService } from "../model-scoring/model-scoring.service";
import { ScoringProfileValidationError } from "../model-scoring/model-scoring.schema";
import { SystemConfigService } from "../system-config/system-config.service";
import { TrialBackendClient, TrialBackendError } from "../trial-backend-client";
import { ModelTrialRepository } from "./model-trial.repository";
import {
  isLiveRunCategory,
  TRIAL_ACTIVE_STATUSES,
  TRIAL_TERMINAL_STATUSES,
  TrialFeatureDisabledError,
  TrialInvalidStateError,
  TrialLiveCategoryUnsupportedError,
  TrialNotFoundError,
  type CreateModelTrialInput,
  type ModelTrialDocument,
  type ModelTrialOutput,
  type SetTrialWinnerInput,
  type TrialShortlistStatus,
} from "./model-trial.schema";

interface TrialContext {
  headers: Headers;
  actorId: ObjectId;
}

export interface TrialCreditEstimate {
  modelCount: number;
  creditsEstimated: number;
  balance: number;
  sufficient: boolean;
}

export interface SetWinnerResult {
  trial: ModelTrialDocument;
  shortlistStatus: TrialShortlistStatus;
  evaluationId: string | null;
  winnerModelId: string | null;
}

function isTerminal(status: ModelTrialDocument["status"]): boolean {
  return (TRIAL_TERMINAL_STATUSES as readonly string[]).includes(status);
}

function isActive(status: ModelTrialDocument["status"]): boolean {
  return (TRIAL_ACTIVE_STATUSES as readonly string[]).includes(status);
}

export function serializeTrial(doc: ModelTrialDocument): Record<string, unknown> {
  return JSON.parse(
    JSON.stringify(doc, (_key, value) => {
      if (value instanceof ObjectId) return value.toString();
      if (value instanceof Date) return value.toISOString();
      return value;
    }),
  ) as Record<string, unknown>;
}

export class ModelTrialService {
  private repo: ModelTrialRepository;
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
    private deps?: { backendClient?: TrialBackendClient },
  ) {
    this.repo = new ModelTrialRepository(db, orgId);
    this.scoring = new ModelScoringService(db);
    this.billing = new BillingService(db, orgId);
    this.billingRepo = new BillingRepository(db, orgId);
    this.evalRepo = new EvaluationRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.flags = new SystemConfigService(db);
    this.registry = new InferenceRegistryService(db);
  }

  private get backend(): TrialBackendClient {
    return this.deps?.backendClient ?? new TrialBackendClient();
  }

  async assertEnabled(): Promise<void> {
    const enabled = await this.flags.isFeatureEnabled(this.orgId, "enableModelTrials");
    if (!enabled) throw new TrialFeatureDisabledError();
  }

  async estimateForCategory(options: {
    categoryId: string;
    providerSlugs?: string[];
    topN?: number;
  }): Promise<TrialCreditEstimate> {
    await this.assertEnabled();
    const preview = await this.scoring.previewTopN(options);
    const modelCount = preview.models.length;
    const creditsEstimated = estimateTrialCredits(modelCount);
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async estimateForTrial(trialId: ObjectId): Promise<TrialCreditEstimate> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new TrialNotFoundError(trialId.toString());
    const creditsEstimated = trial.creditsEstimated;
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount: trial.models.length,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async listByPreset(presetId: ObjectId): Promise<ModelTrialDocument[]> {
    await this.assertEnabled();
    return this.repo.findByPreset(presetId);
  }

  async getTrial(trialId: ObjectId, ctx?: TrialContext): Promise<ModelTrialDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new TrialNotFoundError(trialId.toString());
    if (isActive(trial.status)) {
      return this.syncFromBackend(trialId, ctx);
    }
    return trial;
  }

  async createAndRun(
    input: CreateModelTrialInput,
    ctx: TrialContext,
  ): Promise<ModelTrialDocument> {
    await this.assertEnabled();

    if (!isLiveRunCategory(input.categoryId)) {
      throw new TrialLiveCategoryUnsupportedError(input.categoryId);
    }

    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new TrialInvalidStateError("prompt is required");
    }

    if (!ObjectId.isValid(input.presetId)) {
      throw new TrialInvalidStateError("presetId is invalid");
    }

    let preview;
    try {
      preview = await this.scoring.previewTopN({
        categoryId: input.categoryId,
        providerSlugs: input.providerSlugs,
        topN: input.topN,
      });
    } catch (err) {
      if (err instanceof ScoringProfileValidationError) {
        throw new TrialInvalidStateError(err.message);
      }
      throw err;
    }

    if (preview.models.length === 0) {
      throw new TrialInvalidStateError(
        preview.warning ?? "No active models match this category and provider filter.",
      );
    }

    const creditsEstimated = estimateTrialCredits(preview.models.length);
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
      models: preview.models.map((m) => ({
        inferenceId: m.inferenceId,
        displayName: m.displayName,
        providerSlug: m.providerSlug,
        rank: m.rank,
        finalScore: m.finalScore,
      })),
      outputs: [],
      status: "queued",
      progress: { completed: 0, total: preview.models.length },
      creditsEstimated,
      creditsCharged: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (creditsEstimated > 0) {
      try {
        await this.billing.deductCredits(
          creditsEstimated,
          "model_trial",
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
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      await this.repo.setStatus(trial._id, "failed", {
        errorMessage: err instanceof Error ? err.message : "Failed to submit trial",
      });
      throw err;
    }

    const queued = await this.repo.update(trial._id, { executionJobId });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "trial.create",
        resourceType: "modelTrial",
        resourceId: trial._id,
        after: {
          categoryId: input.categoryId,
          modelCount: preview.models.length,
          creditsEstimated,
        },
        headers: ctx.headers,
      }),
    );

    return queued ?? trial;
  }

  async syncFromBackend(
    trialId: ObjectId,
    ctx?: TrialContext,
  ): Promise<ModelTrialDocument> {
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new TrialNotFoundError(trialId.toString());
    if (isTerminal(trial.status) && (trial.status !== "completed" || trial.outputs.length > 0)) {
      return trial;
    }

    const jobId = trial.executionJobId ?? trial._id.toString();
    let remote;
    try {
      remote = await this.backend.getStatus(jobId);
    } catch (err) {
      if (err instanceof TrialBackendError && err.statusCode === 404) {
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
      const outputs: ModelTrialOutput[] = results.outputs.map((row) => ({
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

  async cancelTrial(trialId: ObjectId, ctx: TrialContext): Promise<ModelTrialDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new TrialNotFoundError(trialId.toString());
    if (isTerminal(trial.status)) {
      throw new TrialInvalidStateError(`Cannot cancel a ${trial.status} trial`);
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
        action: "trial.cancel",
        resourceType: "modelTrial",
        resourceId: trialId,
        before: { status: trial.status },
        after: { status: "cancelled" },
        headers: ctx.headers,
      }),
    );

    return updated ?? trial;
  }

  async setWinner(
    trialId: ObjectId,
    input: SetTrialWinnerInput,
    ctx: TrialContext,
  ): Promise<SetWinnerResult> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new TrialNotFoundError(trialId.toString());
    if (trial.status !== "completed") {
      throw new TrialInvalidStateError("Winner can only be set on a completed trial");
    }

    const inferenceId = input.inferenceId.trim();
    if (!trial.models.some((m) => m.inferenceId === inferenceId)) {
      throw new TrialInvalidStateError(
        `Model "${inferenceId}" was not part of this trial`,
      );
    }

    const output = trial.outputs.find((row) => row.inferenceId === inferenceId);
    if (!output?.text || output.error) {
      throw new TrialInvalidStateError(
        `Model "${inferenceId}" did not produce a successful output`,
      );
    }

    const resolved = await this.registry.resolveCatalogModelIds([inferenceId]);
    const winnerModelId = resolved.byInferenceId[inferenceId] ?? null;

    let shortlistStatus: TrialShortlistStatus = winnerModelId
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
        action: "trial.winner",
        resourceType: "modelTrial",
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

  private async resolveShortlistTarget(
    trial: ModelTrialDocument,
    evaluationId?: string,
  ) {
    if (evaluationId) {
      if (!ObjectId.isValid(evaluationId)) {
        throw new TrialInvalidStateError("evaluationId is invalid");
      }
      const evaluation = await this.evalRepo.findById(new ObjectId(evaluationId));
      if (!evaluation) {
        throw new TrialInvalidStateError("Evaluation not found");
      }
      if (evaluation.presetId?.toString() !== trial.presetId.toString()) {
        throw new TrialInvalidStateError(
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
      reason: "model_trial",
    });
    if (charges.length === 0) return;

    await this.billingRepo.addCredits(amount, "refund", { referenceId });
  }
}

export { InsufficientCreditsError };
