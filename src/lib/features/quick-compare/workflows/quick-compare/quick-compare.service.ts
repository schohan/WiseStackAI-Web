import { hasMustHaves, type MustHaves } from "../../../../must-haves";
import { spendableCredits, type CreditSpender } from "../../../billing/workflows/accounts/credit-limits";
import { hasAnswer } from "../../../../quick-compare-rules";
import { isSamePair } from "./quick-compare-preference-ranking";
import { assertModelsMeetOrgAccess, hostRoutingFor, modelsOutsideOrgAccess } from "../../../../modules/model-access/model-access";
import { CaseFileService } from "../../../golden-datasets/workflows/case-files/case-files";
import { modelsThatCannotReadImages, resolveAttachmentLimits } from "./quick-compare-attachment";
import { attachmentLimitProblem, choiceNameProblem, choiceNoteProblem, CHOICE_NAME_MAX, CHOICE_NOTE_MAX } from "../../../../quick-compare-rules";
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
import { recordProviderCosts } from "../../../spend/workflows/provider-cost/provider-cost.service";
import { resolveInferenceCredentials } from "../../../model-ingestion/workflows/source-management/resolve-credentials";
import { PromptNotFoundError } from "../../../../modules/prompts/prompt.schema";
import { PromptTemplateService } from "../../../../modules/prompts/prompt.service";
import { BenchmarkScenarioService } from "../../../../modules/benchmark-scenarios/benchmark-scenario.service";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { JobConflictError } from "../../../../modules/job-queue/job-queue.schema";
import { DEFAULT_MOCK_SCENARIO } from "../../../../modules/model-run/mock-caller";
import type { ModelRunOutput } from "../../../../modules/model-run/model-run";
import { inference, jobStatus } from "../../../../config";
import {
  QUICK_COMPARE_JOB,
  quickCompareActiveKey,
  type QuickCompareJobPayload,
  type QuickCompareRunUpdate,
} from "./quick-compare-job.schema";
import { customerFacingProviderError } from "../../../../shared/provider-account-failure";
import { workflowErrorFields, workflowLog } from "../../../../shared/workflow-log";
import { QuickCompareRepository, type QuickCompareProjectSummary } from "./quick-compare.repository";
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
  type QuickCompareAttachment,
  type QuickCompareSnapshotModel,
  type SetQuickCompareWinnerInput,
  type QuickCompareShortlistStatus,
} from "./quick-compare.schema";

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

function toQuickCompareOutput(row: ModelRunOutput): QuickCompareOutput {
  const usage = row.usage;
  return {
    inferenceId: row.inferenceId,
    text: row.text,
    ...(row.assets && row.assets.length > 0 ? { assets: row.assets } : {}),
    latencyMs: row.latencyMs,
    tokenCount: row.tokenCount ?? usage?.totalTokens,
    ...(usage?.promptTokens != null ? { inputTokenCount: usage.promptTokens } : {}),
    ...(usage?.completionTokens != null ? { outputTokenCount: usage.completionTokens } : {}),
    ...(usage ? { usage } : {}),
    error: customerFacingProviderError(row.error),
  };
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
  private queueRepo?: JobQueueRepository;

  /** Built on first use, so a service that never queues doesn't touch the collection. */
  private get queue(): JobQueueRepository {
    this.queueRepo ??= new JobQueueRepository(this.db);
    return this.queueRepo;
  }

  constructor(
    private db: Db,
    private orgId: ObjectId,
    private deps?: {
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

  async assertEnabled(): Promise<void> {
    if (this.deps?.viewerIsSuperadmin) return;
    const enabled = await this.flags.isFeatureEnabled(this.orgId, "enableQuickCompare");
    if (!enabled) throw new QuickCompareFeatureDisabledError();
  }

  async estimateForCategory(options: {
    categoryId: string;
    providerSlugs?: string[];
    topN?: number;
  }, spender: CreditSpender = {}): Promise<QuickCompareCreditEstimate> {
    await this.assertEnabled();
    const preview = await this.scoring.previewTopN(options);
    const modelCount = preview.models.length;
    const creditsEstimated = estimateQuickCompareCredits(modelCount);
    const { balance, available } = await spendableCredits(this.db, this.orgId, spender);
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: available >= creditsEstimated,
    };
  }

  async estimateForCount(modelCount: number, spender: CreditSpender = {}): Promise<QuickCompareCreditEstimate> {
    await this.assertEnabled();
    if (!Number.isInteger(modelCount) || modelCount < 0 || modelCount > QUICK_COMPARE_MAX_MODELS) {
      throw new QuickCompareInvalidStateError(
        `model count must be between 0 and ${QUICK_COMPARE_MAX_MODELS}`,
      );
    }
    const creditsEstimated = estimateQuickCompareCredits(modelCount);
    const { balance, available } = await spendableCredits(this.db, this.orgId, spender);
    return {
      modelCount,
      creditsEstimated,
      balance,
      sufficient: available >= creditsEstimated,
    };
  }

  async estimateForQuickCompare(trialId: ObjectId, userId?: ObjectId): Promise<QuickCompareCreditEstimate> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    const creditsEstimated = trial.creditsEstimated;
    const { balance, available } = await spendableCredits(this.db, this.orgId, { userId, projectId: trial.projectId });
    return {
      modelCount: trial.models.length,
      creditsEstimated,
      balance,
      sufficient: available >= creditsEstimated,
    };
  }

  async listByProject(
    projectId: ObjectId,
    options?: { archived?: boolean },
  ): Promise<QuickCompareDocument[]> {
    await this.assertEnabled();
    return this.repo.findByProject(projectId, options);
  }

  /** Counts for the project cards, keyed by project id. Projects with none are left out. */
  async summarizeByProjects(
    projectIds: ObjectId[],
  ): Promise<Record<string, QuickCompareProjectSummary>> {
    await this.assertEnabled();
    if (projectIds.length === 0) return {};
    return Object.fromEntries(await this.repo.summarizeByProjects(projectIds));
  }

  /** The project's comparisons by id, archived ones included, and how many are not archived. */
  async listProjectIds(projectId: ObjectId): Promise<{ active: number; ids: Set<string> }> {
    await this.assertEnabled();
    const rows = await this.repo.listIds(projectId);
    return { active: rows.filter((row) => !row.archivedAt).length, ids: new Set(rows.map((row) => row._id.toString())) };
  }

  async getQuickCompare(trialId: ObjectId, _ctx?: QuickCompareContext): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    // The job keeps the document current. A match that has gone quiet is checked against its job.
    if (isActive(trial.status) && Date.now() - trial.updatedAt.getTime() >= jobStatus.pollIntervalMs) {
      return this.reconcileWithJob(trialId);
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
    const attachments = await this.resolveAttachments(input.attachmentFileIds, resolvedModels);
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
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(binding.promptTemplateId
        ? {
            promptTemplateId: binding.promptTemplateId,
            promptTemplateEdited: binding.promptTemplateEdited === true,
            ...(binding.promptTemplateVersion ? { promptTemplateVersion: binding.promptTemplateVersion } : {}),
            ...(binding.promptVariables ? { promptVariables: binding.promptVariables } : {}),
          }
        : {}),
      ...(hasMustHaves(input.mustHaves) ? { mustHaves: input.mustHaves } : {}),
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

    let executionJobId: string;
    try {
      const mockScenario = await this.prepareRun(trial, input.mockScenario);
      executionJobId = await this.enqueueRun(trial, prompt, trial.currentRunId!, mockScenario);
    } catch (err) {
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      await this.markTrialFailed(trial._id, { errorMessage: err instanceof Error ? err.message : "Failed to start the run" });
      throw err;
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
    const previousAttachments = trial.attachments ?? [];
    const nextAttachments = await this.resolveAttachments(
      input.attachmentFileIds === undefined
        ? previousAttachments.map((file) => file.fileId)
        : (input.attachmentFileIds ?? []),
      nextModels,
    );
    const modelsChanged = nextModels !== trial.models;
    const previousModels = trial.models;
    const previousRoutes = trial.billingRoutes;
    const previousRunner = trial.runner;
    trial.models = nextModels;
    trial.attachments = nextAttachments;

    const winnerPinnedToCurrent =
      Boolean(trial.winnerInferenceId) &&
      (!trial.winnerRunId || trial.winnerRunId === archivedRun.id);

    const promptTemplateEdited = await this.promptEditedFlag(trial, prompt, ctx);
    const creditsEstimated = estimateQuickCompareCredits(nextModels.length);
    // The run's id: the job reports progress against it, so a late update from an earlier run is dropped.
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
        trial.attachments = previousAttachments;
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

    let mockScenario: string | undefined;
    try {
      mockScenario = await this.prepareRun(trial, input.mockScenario);
    } catch (err) {
      trial.models = previousModels;
      trial.attachments = previousAttachments;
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
        await this.markTrialFailed(trial._id, { errorMessage: err instanceof Error ? err.message : "Failed to start the run" });
      }
      throw err;
    }

    // Saved before the job is queued, so the worker never sees a run this match doesn't know.
    const queued = await this.repo.resetForRerun(trial._id, {
      prompt,
      ...(promptTemplateEdited != null ? { promptTemplateEdited } : {}),
      creditsEstimated,
      creditsCharged: creditsEstimated,
      models: nextModels,
      attachments: nextAttachments,
      currentRunId: nextRunId,
      archivedRun,
      ...(winnerPinnedToCurrent ? { winnerRunId: archivedRun.id } : {}),
    });
    if (!queued) {
      trial.models = previousModels;
      trial.attachments = previousAttachments;
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      throw new QuickCompareInvalidStateError("This match is already running");
    }

    try {
      queued.executionJobId = await this.enqueueRun(queued, prompt, nextRunId, mockScenario);
      await this.repo.update(trial._id, { executionJobId: queued.executionJobId });
    } catch (err) {
      await this.refundCreditsIfNeeded(trial._id, creditsEstimated);
      await this.markTrialFailed(trial._id, { errorMessage: err instanceof Error ? err.message : "Failed to start the run" });
      throw err;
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
          attachmentsChanged:
            nextAttachments.map((file) => file.fileId).join() !== previousAttachments.map((file) => file.fileId).join(),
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
      ...(trial.attachments?.length ? { attachments: trial.attachments.map((file) => ({ ...file })) } : {}),
      models: trial.models.map((model) => ({ ...model })),
      outputs: trial.outputs.map((output) => ({ ...output })),
      ...(trial.judgments?.length ? { judgments: trial.judgments.map((vote) => ({ ...vote })) } : {}),
      status: trial.status,
      ...(trial.runner ? { runner: trial.runner } : {}),
      ...(trial.errorMessage ? { errorMessage: trial.errorMessage } : {}),
      ...(trial.startedAt ? { startedAt: trial.startedAt } : {}),
      ...(trial.completedAt ? { completedAt: trial.completedAt } : {}),
      createdAt: trial.startedAt ?? trial.createdAt,
    };
  }

  /**
   * For a match that has gone quiet: if its job is no longer queued or running, the run was
   * lost (for example the job was deleted), so the match fails and its credits come back.
   */
  async reconcileWithJob(trialId: ObjectId): Promise<QuickCompareDocument> {
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    if (isSettled(trial)) return trial;
    if (await this.queue.getActiveByKey(quickCompareActiveKey(trialId))) return trial;
    const updated = await this.markTrialFailed(trialId, {
      errorMessage: "The run stopped before it finished. Run it again.",
    });
    await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);
    return updated ?? trial;
  }

  /**
   * The one place a run's progress or result changes a match. Called by the Quick Compare
   * job as it runs. `stale`: the update belongs to an earlier run of this match and is dropped.
   */
  async recordRunUpdate(
    trialId: ObjectId,
    runId: string,
    update: QuickCompareRunUpdate,
  ): Promise<"ok" | "not_found" | "stale"> {
    const trial = await this.repo.findById(trialId);
    if (!trial) return "not_found";
    if (trial.currentRunId && runId !== trial.currentRunId) return "stale";
    if (isSettled(trial)) return "ok";
    const total = trial.progress.total;
    const progress = {
      completed: update.progress != null && total > 0 ? Math.min(total, Math.round(update.progress * total)) : trial.progress.completed,
      total,
    };
    const errorMessage = customerFacingProviderError(update.errorMessage);

    if (update.status === "running") {
      await this.repo.setStatus(trialId, "running", {
        progress,
        startedAt: trial.startedAt ?? new Date(),
        errorMessage,
      });
      return "ok";
    }

    if (update.status === "failed" || update.status === "cancelled") {
      if (update.status === "failed") await this.markTrialFailed(trialId, { progress, errorMessage });
      else await this.repo.setStatus(trialId, "cancelled", { progress, errorMessage });
      await this.refundCreditsIfNeeded(trialId, trial.creditsCharged);
      return "ok";
    }

    const outputs = await this.addOutputEconomics(trial, (update.outputs ?? []).map(toQuickCompareOutput));
    await this.repo.setStatus(trialId, "completed", {
      outputs,
      progress: { completed: total, total },
      errorMessage,
    });
    await this.recordQuickCompareProviderCosts(trial, outputs);
    return "ok";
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
      // A router has no list price; use what the provider says the call cost.
      const observedCost = observedProjection.projectedCostPerRequestUsd ?? output.usage?.costUsd;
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

    const job = await this.queue.getActiveByKey(quickCompareActiveKey(trialId));
    if (job) await this.queue.requestCancel(job._id);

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

    // Voting on the same pair again replaces this person's earlier vote.
    const kept = (trial.judgments ?? []).filter((earlier) =>
      !(rater === "user" && earlier.rater === "user" && earlier.createdBy?.equals(ctx.actorId) && isSamePair(earlier, judgment)));
    const judgments = [...kept, judgment];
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

  /** Keeps a model that answered in any finished run as a finalist, or drops it. */
  async setFinalist(
    trialId: ObjectId,
    input: { inferenceId: string; finalist: boolean },
    ctx: QuickCompareContext,
  ): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    const answered = [trial, ...(trial.runs ?? [])].some(
      (run) => run.status === "completed" && hasAnswer(run.outputs.find((row) => row.inferenceId === input.inferenceId)),
    );
    if (input.finalist && !answered) {
      throw new QuickCompareInvalidStateError("Only a model that answered in this comparison can be a finalist.");
    }
    const updated = await this.repo.setFinalist(trialId, input.inferenceId, input.finalist);
    if (!updated) throw new QuickCompareNotFoundError(trialId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickcompare.finalist",
        resourceType: "quickCompare",
        resourceId: trialId,
        after: { inferenceId: input.inferenceId, finalist: input.finalist },
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  /** Sets the comparison's must-haves, or clears them. Models that already ran are checked against the new ones. */
  async setMustHaves(trialId: ObjectId, mustHaves: MustHaves, ctx: QuickCompareContext): Promise<QuickCompareDocument> {
    await this.assertEnabled();
    const trial = await this.repo.findById(trialId);
    if (!trial) throw new QuickCompareNotFoundError(trialId.toString());
    const updated = await this.repo.setMustHaves(trialId, hasMustHaves(mustHaves) ? mustHaves : null);
    if (!updated) throw new QuickCompareNotFoundError(trialId.toString());
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickcompare.must_haves",
        resourceType: "quickCompare",
        resourceId: trialId,
        before: { mustHaves: trial.mustHaves ?? null },
        after: { mustHaves: updated.mustHaves ?? null },
        headers: ctx.headers,
      }),
    );
    return updated;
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
    const name = input.name.trim();
    const note = input.note?.trim() ?? "";
    const nameProblem = choiceNameProblem(name) ?? choiceNoteProblem(note);
    if (nameProblem) throw new QuickCompareInvalidStateError(nameProblem);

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

    const now = new Date();
    const previous = trial.winnerInferenceId && trial.choice
      ? {
          ...trial.choice,
          inferenceId: trial.winnerInferenceId,
          ...(trial.winnerRunId ? { runId: trial.winnerRunId } : {}),
          ...(trial.winnerModelId ? { modelId: trial.winnerModelId } : {}),
          replacedAt: now,
        }
      : null;
    const updated = await this.repo.setChoice(trialId, {
      winnerInferenceId: inferenceId,
      winnerModelId: winnerModelId ?? undefined,
      winnerRunId: located.runId,
      choice: {
        name: name.slice(0, CHOICE_NAME_MAX),
        ...(note ? { note: note.slice(0, CHOICE_NOTE_MAX) } : {}),
        chosenBy: ctx.actorId,
        chosenAt: now,
      },
      previous,
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickcompare.winner",
        resourceType: "quickCompare",
        resourceId: trialId,
        after: {
          choiceName: name,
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
    if (!hasAnswer(output)) {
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
    if (!hasAnswer(output)) {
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

  /**
   * Records how the run will be billed and whether it is a mock, before it is queued.
   * Credentials are resolved again by the worker when it calls the models.
   */
  private async prepareRun(trial: QuickCompareDocument, mockScenario: string | undefined): Promise<string | undefined> {
    const credentialCache = new Map<string, Awaited<ReturnType<typeof resolveInferenceCredentials>>>();
    const billingRoutes: NonNullable<QuickCompareDocument["billingRoutes"]> = [];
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
    }
    const scenario = mockScenario ?? (inference.mode === "mock" ? DEFAULT_MOCK_SCENARIO : undefined);
    const runner = scenario ? "mock" : "live";
    trial.billingRoutes = billingRoutes;
    trial.runner = runner;
    await this.repo.update(trial._id, { billingRoutes, runner });
    return scenario;
  }

  /** Queues the run for a worker. Returns the job id. `mockScenario` comes from `prepareRun`. */
  private async enqueueRun(
    trial: QuickCompareDocument,
    prompt: string,
    runId: string,
    mockScenario: string | undefined,
  ): Promise<string> {
    // Checked at dispatch so a hosting list changed after the run was accepted still applies.
    const hostRouting = await hostRoutingFor(this.db, this.orgId, {
      by: "inferenceId",
      ids: trial.models.map((model) => model.inferenceId),
    });
    const billingByModel = new Map(trial.billingRoutes?.map((route) => [route.inferenceId, route.billingProvider]));
    const payload: QuickCompareJobPayload = {
      organizationId: this.orgId.toHexString(),
      trialId: trial._id.toHexString(),
      runId,
      prompt,
      ...(trial.context ? { context: trial.context } : {}),
      ...(trial.attachments?.length ? { attachmentFileIds: trial.attachments.map((file) => file.fileId) } : {}),
      ...(mockScenario ? { mockScenario } : {}),
      models: trial.models.map((model) => ({
        inferenceId: model.inferenceId,
        displayName: model.displayName,
        providerSlug: model.providerSlug,
        ...(trial.categoryId === "text-to-image" ? { outputModalities: ["image"] } : {}),
        // Host pinning applies only to OpenRouter; a direct adapter (BYOK) has one host.
        ...((billingByModel.get(model.inferenceId) ?? "openrouter") === "openrouter" && hostRouting.has(model.inferenceId)
          ? { hostingOnly: hostRouting.get(model.inferenceId)!.hosts }
          : {}),
      })),
    };
    const ids = { comparisonId: trial._id.toString(), runId };
    const details = { modelCount: trial.models.length, runner: trial.runner, promptChars: prompt.length };
    const log = workflowLog("quick_compare", { step: "service.enqueueRun", orgId: this.orgId.toString(), ...ids });
    try {
      const job = await this.queue.enqueue({
        type: QUICK_COMPARE_JOB,
        payload,
        activeKey: quickCompareActiveKey(trial._id),
        // A crashed worker's run is retried once; models are called again.
        maxAttempts: 2,
        logFields: { workflow: "quick_compare", ...ids, ...details },
      });
      log.info({ jobId: job._id.toHexString(), ...details }, "Quick Compare queued");
      return job._id.toHexString();
    } catch (err) {
      log.error(workflowErrorFields(err), "Quick Compare enqueue failed");
      if (err instanceof JobConflictError) throw new QuickCompareInvalidStateError("This match is already running");
      throw err;
    }
  }

  /**
   * The attached files, checked to exist, to fit the system's count and total size limits, and to go
   * only to models that read images. Repeated ids count once.
   */
  private async resolveAttachments(
    fileIds: string[] | undefined,
    models: QuickCompareSnapshotModel[],
  ): Promise<QuickCompareAttachment[]> {
    const ids = [...new Set((fileIds ?? []).filter(Boolean))];
    if (ids.length === 0) return [];
    const limits = await resolveAttachmentLimits(this.db, this.orgId);
    // Count first, so a long list is refused before any file is looked up.
    const tooMany = attachmentLimitProblem(ids.map(() => ({})), limits);
    if (tooMany) throw new QuickCompareInvalidStateError(tooMany);
    const service = new CaseFileService(this.db, this.orgId);
    const files = await Promise.all(ids.map((id) => service.find(id)));
    if (files.some((file) => !file)) {
      throw new QuickCompareInvalidStateError("An attached file was not found or is no longer kept. Attach it again.");
    }
    const attachments = files.map((file, index) => ({
      fileId: ids[index],
      name: file!.originalName,
      mimeType: file!.mimeType,
      sizeBytes: file!.sizeBytes,
    }));
    const tooLarge = attachmentLimitProblem(attachments, limits);
    if (tooLarge) throw new QuickCompareInvalidStateError(tooLarge);
    const blind = await modelsThatCannotReadImages(this.db, models.map((model) => model.inferenceId));
    if (blind.length > 0) {
      const names = models.filter((model) => blind.includes(model.inferenceId)).map((model) => model.displayName);
      throw new QuickCompareInvalidStateError(
        `${names.join(", ")} can't read images. Pick models marked "Reads images" to compare on attached files.`,
      );
    }
    return attachments;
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
