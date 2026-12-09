import { assertModelsMeetOrgAccess, hostRoutingFor, modelsOutsideOrgAccess } from "../../../../modules/model-access/model-access";
import { CaseFileService } from "../../../golden-datasets/workflows/case-files/case-files";
import { modelsThatCannotReadImages } from "./quick-compare-attachment";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { BillingRepository } from "../../../billing/workflows/accounts/billing.repository";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import { InsufficientCreditsError, type CreditLedgerWriteOptions } from "../../../billing/workflows/accounts/billing.schema";
import {
  CREDIT_COSTS,
  estimateQuickCompareCredits,
} from "../../../billing/workflows/accounts/credit-costs";
import {
  buildEqualModelLines,
  refundLedgerOptions,
  selectChargeToReverse,
} from "../../../spend/workflows/reporting/credit-spend-lines";
import { loadInferenceRateSnapshots } from "../../../spend/workflows/reporting/credit-spend-rates";
import { BenchmarkRepository } from "../../../benchmarks/workflows/runs/benchmark.repository";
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
import { BenchmarkScenarioService } from "../../../../modules/benchmark-scenarios/benchmark-scenario.service";
import { assertModelsMeetProjectCompliance } from "../../../../modules/projects/project-model-filter";
import { QuickCompareBackendClient, QuickCompareBackendError } from "../../../../modules/quick-compare-backend-client";
import type {
  QuickCompareRunOutput,
  QuickCompareRunStatus,
  QuickCompareStatusCallback,
} from "../../../../modules/cross-service-contracts";
import { jobStatus } from "../../../../config";
import { customerFacingProviderError } from "../../../../shared/provider-account-failure";
import { workflowErrorFields, workflowLog } from "../../../../shared/workflow-log";
import { QuickCompareRepository } from "./quick-compare.repository";
import {
  isLiveRunCategory,
  QUICK_COMPARE_ACTIVE_STATUSES,
  QUICK_COMPARE_TERMINAL_STATUSES,
  QUICK_COMPARE_MAX_MODELS,
  QuickCompareFeatureDisabledError,
  QuickCompareInvalidStateError,
  QuickCompareLiveCategoryUnsupportedError,
  QuickCompareNotFoundError,
  type AddQuickCompareJudgmentInput,
  type CreateQuickCompareInput,
  type RerunQuickCompareInput,
  type QuickCompareDocument,
  type QuickCompareJudgment,
  type QuickCompareJudgmentPreference,
  type QuickCompareJudgmentStars,
  type QuickCompareOutput,
  type QuickCompareRun,
  type QuickCompareSnapshotModel,
  type SetQuickCompareWinnerInput,
  type QuickCompareShortlistStatus,
} from "./quick-compare.schema";

function quickCompareSubmitErrorMessage(err: unknown): string {
  if (
    err instanceof QuickCompareBackendError &&
    (err.statusCode === 404 || err.message === "not_found")
  ) {
    return "The execution service does not support Quick Compare. Restart the local execution plane and try again.";
  }
  return err instanceof Error ? err.message : "Failed to submit trial";
}

function rethrowSubmitError(err: unknown, message: string): never {
  if (err instanceof QuickCompareBackendError && message !== err.message) {
    throw new QuickCompareBackendError(message, err.statusCode, err.code);
  }
  throw err;
}

interface QuickCompareContext {
  headers: Headers;
  actorId: ObjectId;
  canManageOrg?: boolean;
}

export interface QuickCompareCreditEstimate {
  modelCount: number;
  creditsEstimated: number;
  balance: number;
  sufficient: boolean;
}

export interface SetWinnerResult {
  trial: QuickCompareDocument;
  shortlistStatus: QuickCompareShortlistStatus;
  benchmarkId: string | null;
  winnerModelId: string | null;
}

function isTerminal(status: QuickCompareDocument["status"]): boolean {
  return (QUICK_COMPARE_TERMINAL_STATUSES as readonly string[]).includes(status);
}

function isActive(status: QuickCompareDocument["status"]): boolean {
  return (QUICK_COMPARE_ACTIVE_STATUSES as readonly string[]).includes(status);
}

/** Finished, with nothing left to fetch: a completed match must also have its outputs. */
function isSettled(trial: QuickCompareDocument): boolean {
  return isTerminal(trial.status) && (trial.status !== "completed" || trial.outputs.length > 0);
}

const JUDGMENT_PREFERENCES: readonly QuickCompareJudgmentPreference[] = [
  "left",
  "right",
  "tie",
  "both_poor",
];

function isJudgmentPreference(
  value: unknown,
): value is QuickCompareJudgmentPreference {
  return (
    typeof value === "string" &&
    (JUDGMENT_PREFERENCES as readonly string[]).includes(value)
  );
}

function normalizeJudgmentStars(
  stars: QuickCompareJudgmentStars | undefined,
): QuickCompareJudgmentStars | undefined {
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

export function serializeQuickCompare(doc: QuickCompareDocument): Record<string, unknown> {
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
  sanitizeQuickCompareErrors(body);
  return body;
}

function sanitizeOutputError(output: unknown) {
  if (!output || typeof output !== "object" || !("error" in output)) return;
  const row = output as { error?: unknown };
  if (typeof row.error === "string") {
    row.error = customerFacingProviderError(row.error);
  }
}

function sanitizeQuickCompareErrors(body: Record<string, unknown>) {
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

export class QuickCompareService {
  private repo: QuickCompareRepository;
  private scoring: ModelScoringService;
  private billing: BillingService;
  private billingRepo: BillingRepository;
  private evalRepo: BenchmarkRepository;
  private auditRepo: AuditLogRepository;
  private flags: SystemConfigService;
  private registry: InferenceRegistryService;
  private modelRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
    private deps?: {
      backendClient?: QuickCompareBackendClient;
      /** Platform jobs bypass the tenant flag. Tenant HTTP does not set this. */
      viewerIsSuperadmin?: boolean;
    },
  ) {
    this.repo = new QuickCompareRepository(db, orgId);
    this.scoring = new ModelScoringService(db);
    this.billing = new BillingService(db, orgId);
    this.billingRepo = new BillingRepository(db, orgId);
    this.evalRepo = new BenchmarkRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.flags = new SystemConfigService(db);
    this.registry = new InferenceRegistryService(db);
    this.modelRepo = new ModelRegistryRepository(db);
  }

  private get backend(): QuickCompareBackendClient {
    return this.deps?.backendClient ?? new QuickCompareBackendClient();
  }

  async assertEnabled(): Promise<void> {
    if (this.deps?.viewerIsSuperadmin) return;
    const enabled = await this.flags.isFeatureEnabled(this.orgId, "enableQuickCompare");
    if (!enabled) throw new QuickCompareFeatureDisabledError();
  }

  async estimateForCategory(options: {
    categoryId: string;
    providerSlugs?: string[];
    topN?: number;
  }): Promise<QuickCompareCreditEstimate> {
    await this.assertEnabled();
    const preview = await this.scoring.previewTopN(options);
    const modelCount = preview.models.length;
    const creditsEstimated = estimateQuickCompareCredits(modelCount);
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async estimateForCount(modelCount: number): Promise<QuickCompareCreditEstimate> {
    await this.assertEnabled();
    if (!Number.isInteger(modelCount) || modelCount < 0 || modelCount > QUICK_COMPARE_MAX_MODELS) {
      throw new QuickCompareInvalidStateError(
        `model count must be between 0 and ${QUICK_COMPARE_MAX_MODELS}`,
      );
    }
    const creditsEstimated = estimateQuickCompareCredits(modelCount);
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async estimateForQuickCompare(trialId: ObjectId): Promise<QuickCompareCreditEstimate> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    const creditsEstimated = trial.creditsEstimated;
    const balance = await this.billingRepo.getBalance();
    return {
      modelCount: trial.models.length,
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async listByProject(
    projectId: ObjectId,
    options?: { archived?: boolean },
  ): Promise<QuickCompareDocument[]> {
    await this.assertEnabled();
    return this.repo.findByProject(projectId, options);
  }

  async getQuickCompare(trialId: ObjectId, ctx?: QuickCompareContext): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    // Callbacks keep the document current. Ask the execution plane only when one is overdue.
    if (isActive(trial.status) && Date.now() - trial.updatedAt.getTime() >= jobStatus.pollIntervalMs) {
      return this.syncFromBackend(trialId, ctx);
    }
    return trial;
  }

  async createAndRun(
    input: CreateQuickCompareInput,
    ctx: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    await this.assertEnabled();

    if (!isLiveRunCategory(input.categoryId)) {
      throw new QuickCompareLiveCategoryUnsupportedError(input.categoryId);
    }

    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new QuickCompareInvalidStateError("prompt is required");
    }

    const binding = await new PromptTemplateService(this.db, this.orgId).resolveForRun(
      input.promptTemplateId,
      prompt,
      {
        userId: ctx.actorId,
        canManageOrg: ctx.canManageOrg === true,
        headers: ctx.headers,
      },
      { version: input.promptTemplateVersion, variables: input.promptVariables, projectId: input.projectId },
    );

    if (!ObjectId.isValid(input.projectId)) {
      throw new QuickCompareInvalidStateError("projectId is invalid");
    }
    const scenarioId = input.scenarioId?.trim() || null;
    // Throws BenchmarkScenarioNotFoundError for an id the catalog doesn't know.
    if (scenarioId) await new BenchmarkScenarioService(this.db).getScenario(scenarioId);

    const resolvedModels = await this.resolveSnapshotModels(input);
    await assertModelsMeetProjectCompliance(this.db, this.orgId, input.projectId, {
      by: "inferenceId",
      ids: resolvedModels.map((model) => model.inferenceId),
    });
    const attachment = await this.resolveAttachment(input.attachmentFileId, resolvedModels);
    const creditsEstimated = estimateQuickCompareCredits(resolvedModels.length);
    const now = new Date();

    const planningScenario = await this.resolvePlanningScenario(input);
    const trial = await this.repo.create({
      organizationId: this.orgId,
      teamId:
        input.teamId && input.teamId.trim() !== ""
          ? new ObjectId(input.teamId)
          : null,
      projectId: new ObjectId(input.projectId),
      createdBy: ctx.actorId,
      scenarioId,
      categoryId: input.categoryId,
      providerSlugs: input.providerSlugs?.length ? input.providerSlugs : undefined,
      ...(input.name?.trim() ? { name: input.name.trim().slice(0, 100) } : {}),
      prompt,
      context: input.context?.trim() || undefined,
      ...(attachment ? { attachment } : {}),
      ...(binding.promptTemplateId
        ? {
            promptTemplateId: binding.promptTemplateId,
            promptTemplateEdited: binding.promptTemplateEdited === true,
            ...(binding.promptTemplateVersion ? { promptTemplateVersion: binding.promptTemplateVersion } : {}),
            ...(binding.promptVariables ? { promptVariables: binding.promptVariables } : {}),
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
          "quick_compare",
          await this.quickCompareChargeOptions(trial, creditsEstimated, ctx.actorId),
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
      await this.submitTrialJob(trial, prompt, input.mockScenario, trial.currentRunId);
    } catch (err) {
      const message = quickCompareSubmitErrorMessage(err);
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      await this.markTrialFailed(trial._id, { errorMessage: message });
      throw rethrowSubmitError(err, message);
    }

    const queued = await this.repo.update(trial._id, { executionJobId });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickcompare.create",
        resourceType: "quickCompare",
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
   * Save a project copy of an example match, including its saved outputs.
   * Does not call a model or charge credits. A later rerun is a new attempt.
   */
  async recordExampleCopy(
    input: {
      projectId: string;
      teamId?: string | null;
      categoryId: string;
      prompt: string;
      context?: string;
      models: QuickCompareSnapshotModel[];
      outputs: QuickCompareOutput[];
      inferenceIds?: string[];
      runner?: "mock" | "live";
    },
    ctx: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    if (!isLiveRunCategory(input.categoryId)) {
      throw new QuickCompareLiveCategoryUnsupportedError(input.categoryId);
    }
    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new QuickCompareInvalidStateError("prompt is required");
    }
    if (!ObjectId.isValid(input.projectId)) {
      throw new QuickCompareInvalidStateError("projectId is invalid");
    }

    const models = input.models.length
      ? input.models.slice(0, QUICK_COMPARE_MAX_MODELS)
      : await this.resolveSnapshotModels({
          categoryId: input.categoryId,
          inferenceIds: input.inferenceIds,
        });
    if (models.length === 0) {
      throw new QuickCompareInvalidStateError("This example has no models.");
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
      projectId: new ObjectId(input.projectId),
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
      creditsEstimated: estimateQuickCompareCredits(models.length),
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
        action: "quickcompare.create",
        resourceType: "quickCompare",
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
    input: RerunQuickCompareInput,
    ctx: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    if (!isTerminal(trial.status)) {
      throw new QuickCompareInvalidStateError("This match is already running");
    }

    const prompt = input.prompt.trim();
    if (!prompt) {
      throw new QuickCompareInvalidStateError("prompt is required");
    }

    const archivedRun = this.snapshotFinishedRun(trial);
    if (input.inferenceIds && input.inferenceIds.length === 0) {
      throw new QuickCompareInvalidStateError("Select at least one model.");
    }
    const nextModels = input.inferenceIds
      ? await this.resolveSnapshotModels({
          categoryId: trial.categoryId,
          inferenceIds: input.inferenceIds,
        })
      : trial.models;
    // The project's requirements may have changed since the last run, so check every rerun.
    await assertModelsMeetProjectCompliance(this.db, this.orgId, trial.projectId, {
      by: "inferenceId",
      ids: nextModels.map((model) => model.inferenceId),
    });
    const nextAttachment = await this.resolveAttachment(
      input.attachmentFileId === undefined ? trial.attachment?.fileId : (input.attachmentFileId ?? undefined),
      nextModels,
    );
    const modelsChanged = nextModels !== trial.models;
    const previousModels = trial.models;
    const previousAttachment = trial.attachment;
    const previousRoutes = trial.billingRoutes;
    const previousRunner = trial.runner;
    trial.models = nextModels;
    trial.attachment = nextAttachment;

    const winnerPinnedToCurrent =
      Boolean(trial.winnerInferenceId) &&
      (!trial.winnerRunId || trial.winnerRunId === archivedRun.id);

    const promptTemplateEdited = await this.promptEditedFlag(trial, prompt, ctx);
    const creditsEstimated = estimateQuickCompareCredits(nextModels.length);
    // Created before submit: the execution plane echoes it on callbacks for this run.
    const nextRunId = new ObjectId().toString();
    if (creditsEstimated > 0) {
      try {
        await this.billing.deductCredits(
          creditsEstimated,
          "quick_compare",
          await this.quickCompareChargeOptions(trial, creditsEstimated, ctx.actorId),
          ctx,
        );
      } catch (err) {
        trial.models = previousModels;
        trial.attachment = previousAttachment;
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
      await this.submitTrialJob(trial, prompt, input.mockScenario, nextRunId);
    } catch (err) {
      const message = quickCompareSubmitErrorMessage(err);
      trial.models = previousModels;
      trial.attachment = previousAttachment;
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
      ...(nextAttachment ? { attachment: nextAttachment } : {}),
      currentRunId: nextRunId,
      archivedRun,
      ...(winnerPinnedToCurrent ? { winnerRunId: archivedRun.id } : {}),
    });
    if (!queued) {
      trial.models = previousModels;
      trial.attachment = previousAttachment;
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      throw new QuickCompareInvalidStateError("This match is already running");
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickcompare.rerun",
        resourceType: "quickCompare",
        resourceId: trial._id,
        after: {
          previousStatus: trial.status,
          promptChanged: prompt !== archivedRun.prompt.trim(),
          modelsChanged,
          attachmentChanged: nextAttachment?.fileId !== previousAttachment?.fileId,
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
  }): Promise<QuickCompareSnapshotModel[]> {
    let resolvedModels;
    try {
      if (input.inferenceIds?.length) {
        resolvedModels = await this.scoring.resolveSelectedModels({
          categoryId: input.categoryId,
          inferenceIds: input.inferenceIds,
          maxModels: QUICK_COMPARE_MAX_MODELS,
        });
      } else {
        const preview = await this.scoring.previewTopN({
          categoryId: input.categoryId,
          providerSlugs: input.providerSlugs,
          topN: input.topN,
        });
        if (preview.models.length === 0) {
          throw new QuickCompareInvalidStateError(
            preview.warning ?? "No active models match this category and provider filter.",
          );
        }
        resolvedModels = preview.models;
      }
    } catch (err) {
      if (err instanceof ScoringProfileValidationError || err instanceof QuickCompareInvalidStateError) {
        throw err instanceof QuickCompareInvalidStateError
          ? err
          : new QuickCompareInvalidStateError(err.message);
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
        throw new QuickCompareInvalidStateError(
          "No models satisfy the organization compliance policy",
        );
      }
    }

    // Org model access (filter layer 1): chosen models are refused by name; top-N picks skip them.
    if (input.inferenceIds?.length) {
      await assertModelsMeetOrgAccess(this.db, this.orgId, {
        by: "inferenceId",
        ids: resolvedModels.map((model) => model.inferenceId),
      });
    } else {
      const outside = new Set(
        (await modelsOutsideOrgAccess(this.db, this.orgId, {
          by: "inferenceId",
          ids: resolvedModels.map((model) => model.inferenceId),
        })).map((model) => model.id),
      );
      resolvedModels = resolvedModels.filter((model) => !outside.has(model.inferenceId));
      if (resolvedModels.length === 0) {
        throw new QuickCompareInvalidStateError("No models in this category are allowed by your organization's model access settings.");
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

  private snapshotFinishedRun(trial: QuickCompareDocument): QuickCompareRun {
    if (trial.status !== "completed" && trial.status !== "failed" && trial.status !== "cancelled") {
      throw new QuickCompareInvalidStateError("This match is already running");
    }
    return {
      id: trial.currentRunId ?? new ObjectId().toString(),
      prompt: trial.prompt,
      ...(trial.attachment ? { attachment: { ...trial.attachment } } : {}),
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
    ctx?: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    if (isSettled(trial)) return trial;

    const jobId = trial.executionJobId ?? trial._id.toString();
    let remote;
    try {
      remote = await this.backend.getStatus(jobId);
    } catch (err) {
      if (err instanceof QuickCompareBackendError && err.statusCode === 404) {
        const updated = await this.markTrialFailed(trialId, {
          errorMessage: "Trial job not found on execution plane",
        });
        await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);
        return updated ?? trial;
      }
      throw err;
    }
    void ctx;
    return this.applyRemoteStatus(trial, remote);
  }

  /**
   * A status the execution plane pushed. `stale`: from an earlier run of this match, so it is
   * dropped. `early`: from a run this match has not saved yet (a rerun is submitted before it is
   * saved), so the caller should have it retried.
   */
  async applyStatusCallback(
    trialId: ObjectId,
    callback: QuickCompareStatusCallback,
  ): Promise<"ok" | "not_found" | "stale" | "early"> {
    const trial = await this.repo.findById(trialId);
    if (!trial) return "not_found";
    if (callback.run_id && trial.currentRunId && callback.run_id !== trial.currentRunId) {
      return trial.runs?.some((run) => run.id === callback.run_id) ? "stale" : "early";
    }
    await this.applyRemoteStatus(trial, callback, callback.outputs);
    return "ok";
  }

  /**
   * One place where an execution-plane status changes a match, whether it was pushed
   * (callback) or read (poll). A completed status carries its outputs when pushed; when read,
   * they are fetched from the results endpoint.
   */
  private async applyRemoteStatus(
    trial: QuickCompareDocument,
    remote: QuickCompareRunStatus,
    pushedOutputs?: QuickCompareRunOutput[],
  ): Promise<QuickCompareDocument> {
    if (isSettled(trial)) return trial;
    const trialId = trial._id;
    const jobId = trial.executionJobId ?? trial._id.toString();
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
      const results = pushedOutputs
        ? { outputs: pushedOutputs, error_message: remote.error_message }
        : await this.backend.getResults(jobId);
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
      await this.recordQuickCompareProviderCosts(trial, outputs);
      return updated ?? trial;
    }

    return trial;
  }

  private async resolvePlanningScenario(
    input: CreateQuickCompareInput,
  ): Promise<NamedPlanningScenario | undefined> {
    if (input.inlineScenario) {
      validateWorkloadScenario(input.inlineScenario.scenario);
      const name = input.inlineScenario.name.trim();
      if (!name) throw new QuickCompareInvalidStateError("inlineScenario.name is required");
      return { name, scenario: input.inlineScenario.scenario, source: "inline" };
    }
    const profile = await new WorkloadProfileService(this.db, this.orgId).getEffective({
      teamId: input.teamId ?? undefined,
      projectId: input.projectId,
    });
    if (!profile) {
      if (input.workloadProfile) {
        throw new QuickCompareInvalidStateError("No effective workload profile was found");
      }
      return undefined;
    }
    const key = input.workloadProfile?.scenario ?? "base";
    const scenario = profile.scenarios[key];
    if (!scenario) {
      throw new QuickCompareInvalidStateError(`Workload profile has no ${key} scenario`);
    }
    return {
      name: `${profile.name} — ${key}`,
      scenario,
      source: "workload_profile",
      workloadProfileId: profile._id.toString(),
    };
  }

  private async addOutputEconomics(
    trial: QuickCompareDocument,
    outputs: QuickCompareOutput[],
  ): Promise<QuickCompareOutput[]> {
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
        projectId: trial.projectId.toString(),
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

  async cancelQuickCompare(trialId: ObjectId, ctx: QuickCompareContext): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    if (isTerminal(trial.status)) {
      throw new QuickCompareInvalidStateError(`Cannot cancel a ${trial.status} trial`);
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
        action: "quickcompare.cancel",
        resourceType: "quickCompare",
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
    ctx: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    const alreadyArchived = trial.archivedAt instanceof Date;
    if (archived === alreadyArchived) return trial;

    const updated = await this.repo.setArchived(trialId, archived);
    if (!updated) throw new QuickCompareNotFoundError(trialId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: archived ? "quickcompare.archive" : "quickcompare.restore",
        resourceType: "quickCompare",
        resourceId: trialId,
        before: { archivedAt: trial.archivedAt?.toISOString() ?? null },
        after: { archivedAt: updated.archivedAt?.toISOString() ?? null },
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async deleteQuickCompare(trialId: ObjectId, ctx: QuickCompareContext): Promise<void> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());

    if (isActive(trial.status)) {
      await this.cancelQuickCompare(trialId, ctx);
    }

    const deleted = await this.repo.deleteById(trialId);
    if (!deleted) throw new QuickCompareNotFoundError(trialId.toString());

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickcompare.delete",
        resourceType: "quickCompare",
        resourceId: trialId,
        before: {
          status: trial.status,
          projectId: trial.projectId.toString(),
        },
        after: null,
        headers: ctx.headers,
      }),
    );
  }

  async addJudgment(
    trialId: ObjectId,
    input: AddQuickCompareJudgmentInput,
    ctx: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    if (trial.status !== "completed") {
      throw new QuickCompareInvalidStateError(
        "Judgments can only be recorded on a completed trial",
      );
    }

    const leftInferenceId = input.leftInferenceId.trim();
    const rightInferenceId = input.rightInferenceId.trim();
    if (!leftInferenceId || !rightInferenceId) {
      throw new QuickCompareInvalidStateError(
        "leftInferenceId and rightInferenceId are required",
      );
    }
    if (leftInferenceId === rightInferenceId) {
      throw new QuickCompareInvalidStateError(
        "Cannot compare a model to itself",
      );
    }

    const preference = input.preference;
    if (!isJudgmentPreference(preference)) {
      throw new QuickCompareInvalidStateError("preference is invalid");
    }

    const rater = input.rater ?? "user";
    if (rater !== "user" && rater !== "llm_judge") {
      throw new QuickCompareInvalidStateError("rater is invalid");
    }

    this.assertSuccessfulOutput(trial, leftInferenceId);
    this.assertSuccessfulOutput(trial, rightInferenceId);

    const stars = normalizeJudgmentStars(input.stars);
    const judgment: QuickCompareJudgment = {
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
        action: "quickcompare.judgment",
        resourceType: "quickCompare",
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
    input: SetQuickCompareWinnerInput,
    ctx: QuickCompareContext,
  ): Promise<SetWinnerResult> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());

    const inferenceId = input.inferenceId.trim();
    const located = this.locateWinnerRun(trial, inferenceId, input.runId);

    const resolved = await this.registry.resolveCatalogModelIds([inferenceId]);
    const winnerModelId = resolved.byInferenceId[inferenceId] ?? null;

    let shortlistStatus: QuickCompareShortlistStatus = winnerModelId
      ? "winner_recorded"
      : "unresolved";
    let benchmarkId: string | null = null;

    if (winnerModelId) {
      const benchmark = await this.resolveShortlistTarget(trial, input.benchmarkId);
      if (benchmark) {
        benchmarkId = benchmark._id.toString();
        const existingShort = (benchmark.shortlistedModelIds ?? []).map(String);
        const existingModels = (benchmark.modelIds ?? []).map((id) => id.toString());
        if (!existingShort.includes(winnerModelId) || !existingModels.includes(winnerModelId)) {
          await this.evalRepo.update(benchmark._id, {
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
        action: "quickcompare.winner",
        resourceType: "quickCompare",
        resourceId: trialId,
        after: {
          winnerInferenceId: inferenceId,
          winnerRunId: located.runId,
          winnerModelId,
          shortlistStatus,
          benchmarkId,
        },
        headers: ctx.headers,
      }),
    );

    return {
      trial: updated ?? trial,
      shortlistStatus,
      benchmarkId,
      winnerModelId,
    };
  }

  private locateWinnerRun(
    trial: QuickCompareDocument,
    inferenceId: string,
    runId?: string,
  ): { runId?: string } {
    const requested = runId?.trim() || undefined;
    const archived = requested ? trial.runs?.find((run) => run.id === requested) : undefined;
    const useCurrent = !requested || requested === trial.currentRunId;
    if (requested && !useCurrent && !archived) {
      throw new QuickCompareInvalidStateError(`Run "${requested}" was not part of this match`);
    }
    const models = useCurrent ? trial.models : archived!.models;
    const outputs = useCurrent ? trial.outputs : archived!.outputs;
    const status = useCurrent ? trial.status : archived!.status;
    if (status !== "completed") {
      throw new QuickCompareInvalidStateError("Winner can only be set on a completed run");
    }
    if (!models.some((model) => model.inferenceId === inferenceId)) {
      throw new QuickCompareInvalidStateError(
        `Model "${inferenceId}" was not part of this run`,
      );
    }
    const output = outputs.find((row) => row.inferenceId === inferenceId);
    if (!output?.text || output.error) {
      throw new QuickCompareInvalidStateError(
        `Model "${inferenceId}" did not produce a successful output`,
      );
    }
    return { runId: useCurrent ? trial.currentRunId : archived!.id };
  }

  private assertSuccessfulOutput(
    trial: QuickCompareDocument,
    inferenceId: string,
  ): void {
    if (!trial.models.some((m) => m.inferenceId === inferenceId)) {
      throw new QuickCompareInvalidStateError(
        `Model "${inferenceId}" was not part of this trial`,
      );
    }
    const output = trial.outputs.find((row) => row.inferenceId === inferenceId);
    if (!output?.text || output.error) {
      throw new QuickCompareInvalidStateError(
        `Model "${inferenceId}" did not produce a successful output`,
      );
    }
  }

  private async resolveShortlistTarget(
    trial: QuickCompareDocument,
    benchmarkId?: string,
  ) {
    if (benchmarkId) {
      if (!ObjectId.isValid(benchmarkId)) {
        throw new QuickCompareInvalidStateError("benchmarkId is invalid");
      }
      const benchmark = await this.evalRepo.findById(new ObjectId(benchmarkId));
      if (!benchmark) {
        throw new QuickCompareInvalidStateError("Benchmark not found");
      }
      if (benchmark.projectId?.toString() !== trial.projectId.toString()) {
        throw new QuickCompareInvalidStateError(
          "Benchmark does not belong to this project",
        );
      }
      return benchmark;
    }

    const definitions = await this.evalRepo.findDefinitionsByProject(
      trial.projectId,
      "draft",
    );
    return definitions[0] ?? null;
  }

  private async promptEditedFlag(
    trial: QuickCompareDocument,
    prompt: string,
    ctx: QuickCompareContext,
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
    trial: QuickCompareDocument,
    prompt: string,
    mockScenario: string | undefined,
    runId: string | undefined,
  ): Promise<void> {
    const credentialCache = new Map<
      string,
      Awaited<ReturnType<typeof resolveInferenceCredentials>>
    >();
    const modelsWithCredentials = [];
    const billingRoutes: NonNullable<QuickCompareDocument["billingRoutes"]> = [];
    // Checked at dispatch so a hosting list changed after the run was accepted still applies.
    const hostRouting = await hostRoutingFor(this.db, this.orgId, {
      by: "inferenceId",
      ids: trial.models.map((model) => model.inferenceId),
    });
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
          ? { output_modalities: ["image" as const] }
          : {}),
        // Host pinning applies only to OpenRouter; a direct adapter (BYOK) has one host.
        ...((resolved?.adapter ?? "openrouter") === "openrouter" && hostRouting.has(model.inferenceId)
          ? { hosting_only: hostRouting.get(model.inferenceId)!.hosts }
          : {}),
      });
    }
    trial.billingRoutes = billingRoutes;
    const runner = mockScenario ? "mock" : "live";
    trial.runner = runner;
    await this.repo.update(trial._id, { billingRoutes, runner });
    const log = workflowLog("quick_compare", {
      step: "service.submitTrialJob",
      orgId: this.orgId.toString(),
      jobId: trial._id.toString(),
    });
    log.info(
      { modelCount: trial.models.length, runner, promptChars: prompt.length },
      "submitting Quick Compare job",
    );
    try {
      await this.backend.submitJob({
        job_id: trial._id.toString(),
        organization_id: this.orgId.toString(),
        prompt,
        ...(trial.context ? { context: trial.context } : {}),
        ...(await this.attachmentWire(trial)),
        models: modelsWithCredentials,
        // run_id comes back on status callbacks, so a late one from an earlier run is dropped.
        ...(mockScenario || runId
          ? {
              metadata: {
                ...(mockScenario ? { mock_scenario: mockScenario } : {}),
                ...(runId ? { run_id: runId } : {}),
              },
            }
          : {}),
      });
    } catch (err) {
      log.error(workflowErrorFields(err), "Quick Compare submit failed");
      throw err;
    }
    log.info("Quick Compare job submitted");
  }

  /** The attached file, checked to exist and to go only to models that read images. */
  private async resolveAttachment(
    fileId: string | undefined,
    models: QuickCompareSnapshotModel[],
  ): Promise<QuickCompareDocument["attachment"]> {
    if (!fileId) return undefined;
    const file = await new CaseFileService(this.db, this.orgId).find(fileId);
    if (!file) throw new QuickCompareInvalidStateError("The attached file was not found or is no longer kept.");
    const blind = await modelsThatCannotReadImages(this.db, models.map((model) => model.inferenceId));
    if (blind.length > 0) {
      const names = models.filter((model) => blind.includes(model.inferenceId)).map((model) => model.displayName);
      throw new QuickCompareInvalidStateError(
        `${names.join(", ")} can't read images. Pick models marked "Reads images" to compare on an attached file.`,
      );
    }
    return { fileId, name: file.originalName, mimeType: file.mimeType };
  }

  private async attachmentWire(trial: QuickCompareDocument): Promise<{ attachments?: Array<{ name: string; mime_type: string; url: string }> }> {
    if (!trial.attachment) return {};
    const { urls, missing } = await new CaseFileService(this.db, this.orgId).downloadUrls([trial.attachment.fileId]);
    if (missing.length > 0) throw new QuickCompareInvalidStateError("The attached file is no longer kept. Attach it again.");
    return {
      attachments: [{ name: trial.attachment.name, mime_type: trial.attachment.mimeType, url: urls.get(trial.attachment.fileId) ?? "" }],
    };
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
        reason: "quick_compare",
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

  private async recordQuickCompareProviderCosts(
    trial: QuickCompareDocument,
    outputs: QuickCompareDocument["outputs"],
  ): Promise<void> {
    const writes = outputs.flatMap((output) => {
      const cost = output.usage?.costUsd;
      if (typeof cost !== "number" || !Number.isFinite(cost)) return [];
      const route = trial.billingRoutes?.find((item) => item.inferenceId === output.inferenceId);
      const model = trial.models.find((item) => item.inferenceId === output.inferenceId);
      return [
        {
          sourceKey: `quick_compare:${trial._id.toString()}:${output.inferenceId}`,
          organizationId: this.orgId,
          createdBy: trial.spendActorId ?? trial.createdBy,
          activityId: trial._id.toString(),
          reason: "quick_compare" as const,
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

  private async quickCompareChargeOptions(
    trial: QuickCompareDocument,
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
          unitCredits: CREDIT_COSTS.quickCompareRun,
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
        projectId: trial.projectId,
        createdBy: actorId,
        ...(lines.length > 0 ? { models: lines } : {}),
      },
    };
  }

  private async markTrialFailed(
    trialId: ObjectId,
    extra: Partial<QuickCompareDocument>,
  ): Promise<QuickCompareDocument | null> {
    const current = await this.repo.findById(trialId);
    const updated = await this.repo.setStatus(trialId, "failed", extra);
    if (current?.status === "failed") return updated;
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: null, type: "system" },
        action: "quickcompare.failed",
        resourceType: "quickCompare",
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
    throw new QuickCompareInvalidStateError("inlineScenario.requestPeriod must be day or month");
  }
  for (const key of [
    "requestsPerPeriod",
    "inputTokensPerRequest",
    "outputTokensPerRequest",
    "daysPerMonth",
  ] as const) {
    if (!Number.isFinite(scenario[key]) || scenario[key] < 0) {
      throw new QuickCompareInvalidStateError(`inlineScenario.${key} must be non-negative`);
    }
  }
  if (scenario.daysPerMonth < 1 || scenario.daysPerMonth > 31) {
    throw new QuickCompareInvalidStateError("inlineScenario.daysPerMonth must be between 1 and 31");
  }
}
