import { chargedTo } from "../../../billing/workflows/accounts/credit-limits";
import { pausedProjectIds } from "../../../../modules/projects/project-activity";
import { type Db, type Filter, ObjectId } from "mongodb";
import { getRunLimit, requireAllowedFrequency, RunLimitError } from "../../../../modules/run-limits/run-limits";
import { inference } from "../../../../config";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { DEFAULT_MOCK_SCENARIO } from "../../../../modules/model-run/mock-caller";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import { estimateQuickCompareCredits } from "../../../billing/workflows/accounts/credit-costs";
import { CreditLimitReachedError, InsufficientCreditsError } from "../../../billing/workflows/accounts/billing.schema";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import { createAlert } from "../watch/drift-scanner";
import { DriftRepository } from "../watch/drift.repository";
import { DRIFT_ALERTS_COLLECTION, type DriftAlertDocument } from "../watch/drift.schema";
import {
  DEFAULT_SIMILARITY_THRESHOLD,
  DRIFT_PROMPT_CHECK_JOB,
  DRIFT_PROMPT_WATCHES_COLLECTION,
  MAX_SIMILARITY_THRESHOLD,
  MIN_SIMILARITY_THRESHOLD,
  PromptWatchError,
  promptCheckActiveKey,
  type PromptCheck,
  type PromptCheckJobPayload,
  type PromptWatchDocument,
  type PromptWatchModel,
} from "./prompt-watch.schema";

export interface PromptWatchContext {
  actorId: ObjectId;
  headers: Headers;
}

/** What one check charges: the cost of a one-model comparison. The similarity call is the platform's. */
export const PROMPT_CHECK_CREDITS = estimateQuickCompareCredits(1);

const ACTIVE_CHECK = ["queued", "running"] as const;

/** Watches with no scheduled check later than `date`. One never checked on schedule is due at once. */
export function dueSince(date: Date): Filter<PromptWatchDocument>[] {
  return [{ lastScheduledAt: { $exists: false } }, { lastScheduledAt: { $lte: date } }];
}

/** Whether a check's similarity counts as a changed answer. */
export function answerChanged(similarity: number, threshold: number): boolean {
  return similarity < threshold;
}

export function validThreshold(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_SIMILARITY_THRESHOLD;
  const number = Number(value);
  if (!Number.isFinite(number) || number < MIN_SIMILARITY_THRESHOLD || number > MAX_SIMILARITY_THRESHOLD) {
    throw new PromptWatchError(
      `Set the similarity threshold between ${MIN_SIMILARITY_THRESHOLD} and ${MAX_SIMILARITY_THRESHOLD}.`,
    );
  }
  return Math.round(number * 100) / 100;
}

/** The chosen model, prompt and answer of a comparison's model choice, from the run it was chosen in. */
export function chosenAnswer(trial: QuickCompareDocument): {
  model: PromptWatchModel;
  prompt: string;
  text: string;
  attachmentFileIds: string[];
} {
  if (!trial.winnerInferenceId || !trial.choice) {
    throw new PromptWatchError("Choose a model for this comparison before watching it.");
  }
  const archived = trial.winnerRunId && trial.winnerRunId !== trial.currentRunId
    ? trial.runs?.find((run) => run.id === trial.winnerRunId)
    : undefined;
  const models = archived?.models ?? trial.models;
  const outputs = archived?.outputs ?? trial.outputs;
  const model = models.find((row) => row.inferenceId === trial.winnerInferenceId);
  const output = outputs.find((row) => row.inferenceId === trial.winnerInferenceId);
  if (!model || !output?.text?.trim()) {
    throw new PromptWatchError("The chosen model has no answer to compare with. Run the comparison again.");
  }
  return {
    model: { inferenceId: model.inferenceId, displayName: model.displayName, providerSlug: model.providerSlug },
    prompt: archived?.prompt ?? trial.prompt,
    text: output.text,
    attachmentFileIds: (archived?.attachments ?? trial.attachments ?? []).map((file) => file.fileId),
  };
}

/** A model choice nobody has turned a watch on for. */
export interface UnwatchedChoice {
  quickCompareId: string;
  choiceName: string;
  model: PromptWatchModel;
}

/**
 * Drift watches on comparisons: the chosen model answers the comparison's prompt again on the
 * watch's schedule, and an answer that differs from the baseline raises an `output_changed` alert.
 */
export class PromptWatchService {
  private audit: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.audit = new AuditLogRepository(db);
  }

  private col() {
    return this.db.collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION);
  }

  async findByComparison(quickCompareId: ObjectId): Promise<PromptWatchDocument | null> {
    return this.col().findOne({ organizationId: this.orgId, quickCompareId });
  }

  async findById(watchId: ObjectId): Promise<PromptWatchDocument | null> {
    return this.col().findOne({ organizationId: this.orgId, _id: watchId });
  }

  async listByProject(projectId: ObjectId): Promise<PromptWatchDocument[]> {
    return this.col().find({ organizationId: this.orgId, projectId }).sort({ updatedAt: -1 }).limit(200).toArray();
  }

  /** Model choices in the project with no watch yet, newest first. Archived comparisons are left out. */
  async unwatchedChoices(projectId: ObjectId): Promise<UnwatchedChoice[]> {
    const watched = await this.col().distinct("quickCompareId", { organizationId: this.orgId, projectId });
    const trials = await this.db
      .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
      .find(
        {
          organizationId: this.orgId,
          projectId,
          _id: { $nin: watched },
          winnerInferenceId: { $exists: true },
          "choice.name": { $exists: true },
          archivedAt: { $exists: false },
        },
        { projection: { winnerInferenceId: 1, choice: 1, models: 1, "runs.models": 1 } },
      )
      .sort({ "choice.chosenAt": -1 })
      .limit(200)
      .toArray();
    return trials.map((trial) => {
      const model = [trial.models, ...(trial.runs ?? []).map((run) => run.models)]
        .flat()
        .find((row) => row?.inferenceId === trial.winnerInferenceId);
      return {
        quickCompareId: trial._id.toString(),
        choiceName: trial.choice!.name,
        model: {
          inferenceId: trial.winnerInferenceId!,
          displayName: model?.displayName ?? trial.winnerInferenceId!,
          providerSlug: model?.providerSlug ?? "",
        },
      };
    });
  }

  /** Watches of many projects at once (the Projects page), newest first. */
  async listByProjects(projectIds: ObjectId[]): Promise<PromptWatchDocument[]> {
    if (projectIds.length === 0) return [];
    return this.col()
      .find({ organizationId: this.orgId, projectId: { $in: projectIds } })
      .sort({ updatedAt: -1 })
      .limit(2000)
      .toArray();
  }

  /** The open `output_changed` alert of each watch, keyed by watch id. */
  async openAlerts(watchIds: ObjectId[]): Promise<Map<string, DriftAlertDocument>> {
    if (watchIds.length === 0) return new Map();
    const alerts = await this.db
      .collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
      .find({
        organizationId: this.orgId,
        promptWatchId: { $in: watchIds },
        type: "output_changed",
        status: { $in: ["new", "acknowledged"] },
      })
      .sort({ detectedAt: -1 })
      .toArray();
    const byWatch = new Map<string, DriftAlertDocument>();
    for (const alert of alerts) {
      const key = alert.promptWatchId!.toString();
      if (!byWatch.has(key)) byWatch.set(key, alert);
    }
    return byWatch;
  }

  /**
   * Turns the answer check on, with the chosen answer as its baseline. A watch that already exists
   * keeps its baseline unless the choice moved to another model or answer. A `frequency` faster
   * than the run limit is refused; null follows the organization's schedule.
   */
  async enable(
    quickCompareId: ObjectId,
    input: { similarityThreshold?: unknown; frequency?: unknown },
    ctx: PromptWatchContext,
  ): Promise<PromptWatchDocument> {
    const frequency = input.frequency === undefined || input.frequency === null
      ? input.frequency
      : await this.allowedFrequency(input.frequency);
    return this.save(quickCompareId, ctx, (existing) => ({
      set: {
        similarityThreshold: input.similarityThreshold === undefined && existing
          ? existing.similarityThreshold
          : validThreshold(input.similarityThreshold),
        enabled: true,
        ...(frequency === undefined ? {} : { frequency }),
      },
      audit: { action: "drift.prompt_watch.enable", part: "answers" },
    }));
  }

  private async allowedFrequency(value: unknown) {
    try {
      return requireAllowedFrequency(value, await getRunLimit(this.db, this.orgId, "comparisonWatch"));
    } catch (err) {
      if (err instanceof RunLimitError) throw new PromptWatchError(err.message, err.code);
      throw err;
    }
  }

  /**
   * Turns the new model watch on or off. Turning it on starts counting new models from now, and
   * creates the watch (answer check off) when the comparison has none. Turning it off resolves its
   * open alerts; the models already found stay on the watch for when it is turned on again.
   */
  async watchNewModels(quickCompareId: ObjectId, on: boolean, ctx: PromptWatchContext): Promise<PromptWatchDocument> {
    if (!on) {
      const watch = await this.col().findOneAndUpdate(
        { organizationId: this.orgId, quickCompareId, "newModels.enabled": true },
        { $set: { "newModels.enabled": false, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
      if (!watch) throw new PromptWatchError("New models aren't watched for this comparison", "NOT_FOUND");
      await this.resolveNewModelAlerts(watch._id, ctx.actorId);
      await this.logAudit(ctx, "drift.prompt_watch.disable", quickCompareId, { watchId: watch._id.toString(), part: "newModels" });
      return watch;
    }
    return this.save(quickCompareId, ctx, (existing, now) => ({
      set: existing?.newModels?.enabled
        ? {}
        : {
            newModels: {
              enabled: true,
              since: now,
              reportedIds: existing?.newModels?.reportedIds ?? [],
              found: existing?.newModels?.found ?? [],
            },
          },
      insert: { enabled: false, similarityThreshold: DEFAULT_SIMILARITY_THRESHOLD },
      audit: { action: "drift.prompt_watch.enable", part: "newModels" },
    }));
  }

  /**
   * Takes a found new model off the watch's list. When the list empties, the watch's open
   * `new_model` alerts are resolved.
   */
  async dismissNewModel(quickCompareId: ObjectId, inferenceId: string, ctx: PromptWatchContext): Promise<PromptWatchDocument> {
    const now = new Date();
    const watch = await this.col().findOneAndUpdate(
      { organizationId: this.orgId, quickCompareId, "newModels.found.inferenceId": inferenceId },
      { $pull: { "newModels.found": { inferenceId } }, $set: { updatedAt: now } },
      { returnDocument: "after" },
    );
    if (!watch) throw new PromptWatchError("That model isn't on this watch's list", "NOT_FOUND");
    if ((watch.newModels?.found.length ?? 0) === 0) {
      await this.resolveNewModelAlerts(watch._id, ctx.actorId);
    }
    await this.logAudit(ctx, "drift.prompt_watch.dismiss_model", quickCompareId, { watchId: watch._id.toString(), inferenceId });
    return watch;
  }

  private async resolveNewModelAlerts(watchId: ObjectId, actorId: ObjectId) {
    const now = new Date();
    await this.db.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION).updateMany(
      { organizationId: this.orgId, promptWatchId: watchId, type: "new_model", status: { $in: ["new", "acknowledged"] } },
      { $set: { status: "resolved", resolvedBy: actorId, resolvedAt: now, updatedAt: now } },
    );
  }

  /** Creates or refreshes the watch from the comparison's model choice, with one part's changes. */
  private async save(
    quickCompareId: ObjectId,
    ctx: PromptWatchContext,
    change: (existing: PromptWatchDocument | null, now: Date) => {
      set: Partial<PromptWatchDocument>;
      insert?: Partial<PromptWatchDocument>;
      audit: { action: "drift.prompt_watch.enable"; part: "answers" | "newModels" };
    },
  ): Promise<PromptWatchDocument> {
    const trial = await this.db
      .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
      .findOne({ _id: quickCompareId, organizationId: this.orgId });
    if (!trial) throw new PromptWatchError("Comparison not found", "NOT_FOUND");
    const chosen = chosenAnswer(trial);
    const now = new Date();
    const existing = await this.findByComparison(quickCompareId);
    const { set: partSet, insert = {}, audit } = change(existing, now);
    const rebase = !existing ||
      existing.model.inferenceId !== chosen.model.inferenceId ||
      existing.baseline.source === "comparison" && existing.baseline.text !== chosen.text;
    const set: Partial<PromptWatchDocument> = {
      projectId: trial.projectId,
      teamId: trial.teamId ?? null,
      choiceName: trial.choice!.name,
      model: chosen.model,
      prompt: chosen.prompt,
      ...(trial.context ? { context: trial.context } : {}),
      attachmentFileIds: chosen.attachmentFileIds,
      updatedAt: now,
      ...(rebase ? { baseline: { text: chosen.text, capturedAt: now, source: "comparison" as const } } : {}),
      ...partSet,
    };
    const setOnInsert = Object.fromEntries(Object.entries(insert).filter(([key]) => !(key in set)));
    const watch = await this.col().findOneAndUpdate(
      { organizationId: this.orgId, quickCompareId },
      {
        $set: set,
        $setOnInsert: { organizationId: this.orgId, quickCompareId, createdBy: ctx.actorId, createdAt: now, ...setOnInsert },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!watch) throw new Error("Failed to save the watch");
    // New model scans, and checks with no frequency of their own, run on the org's drift schedule; this makes sure the org has one (daily by default).
    await new DriftRepository(this.db, this.orgId).getConfig();
    await this.logAudit(ctx, audit.action, quickCompareId, {
      watchId: watch._id.toString(),
      part: audit.part,
      choiceName: watch.choiceName,
      model: watch.model.inferenceId,
      threshold: watch.similarityThreshold,
      frequency: watch.frequency ?? "organization schedule",
      rebased: rebase,
    });
    return watch;
  }

  private async logAudit(
    ctx: PromptWatchContext,
    action: "drift.prompt_watch.enable" | "drift.prompt_watch.disable" | "drift.prompt_watch.accept" | "drift.prompt_watch.dismiss_model",
    quickCompareId: ObjectId,
    after: Record<string, unknown>,
  ) {
    await this.audit.log(createAuditEntry({
      organizationId: this.orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action,
      resourceType: "quickCompare",
      resourceId: quickCompareId,
      after,
      headers: ctx.headers,
    }));
  }

  async disable(quickCompareId: ObjectId, ctx: PromptWatchContext): Promise<PromptWatchDocument> {
    const watch = await this.col().findOneAndUpdate(
      { organizationId: this.orgId, quickCompareId },
      { $set: { enabled: false, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!watch) throw new PromptWatchError("This comparison is not watched", "NOT_FOUND");
    await this.logAudit(ctx, "drift.prompt_watch.disable", quickCompareId, { watchId: watch._id.toString(), part: "answers" });
    return watch;
  }

  /**
   * Charges for one check and queues it. `maxCredits` (the drift config's cap) skips a check that
   * costs more. A watch whose last check is still queued or running is refused. A scheduled check
   * passes `dueBefore`: the watch is taken only if its last scheduled check was no later than that,
   * so two passes, or a limit tightened in between, can't run it early.
   */
  async queueCheck(
    watchId: ObjectId,
    input: { trigger: PromptCheck["trigger"]; actorId?: ObjectId; mockScenario?: string; maxCredits?: number; dueBefore?: Date; now?: Date },
  ): Promise<PromptWatchDocument> {
    const watch = await this.findById(watchId);
    if (!watch) throw new PromptWatchError("Watch not found", "NOT_FOUND");
    if (!watch.enabled) throw new PromptWatchError("Turn the watch on before checking it.");
    if ((await pausedProjectIds(this.db, this.orgId, [watch.projectId])).size > 0) {
      throw new PromptWatchError("This project is archived. Restore it before running a check.", "CONFLICT");
    }
    const checkId = new ObjectId().toString();
    const now = input.now ?? new Date();
    const cost = PROMPT_CHECK_CREDITS;
    const due: Filter<PromptWatchDocument> = input.dueBefore ? { $or: dueSince(input.dueBefore) } : {};
    const scheduled = input.trigger === "scheduled" ? { lastScheduledAt: now } : {};
    if (input.maxCredits !== undefined && cost > input.maxCredits) {
      const skipped: PromptCheck = {
        id: checkId, status: "skipped", trigger: input.trigger, queuedAt: now, finishedAt: now, creditsCharged: 0,
        errorMessage: `A check costs ${cost} ${cost === 1 ? "credit" : "credits"}, above the drift cap of ${input.maxCredits}.`,
      };
      const updated = await this.col().findOneAndUpdate(
        { _id: watch._id, organizationId: this.orgId, "lastCheck.status": { $nin: [...ACTIVE_CHECK] }, ...due },
        { $set: { lastCheck: skipped, ...scheduled, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
      return updated ?? watch;
    }
    // Claim the watch first, so two triggers can't both charge.
    const claimed = await this.col().findOneAndUpdate(
      { _id: watch._id, organizationId: this.orgId, enabled: true, "lastCheck.status": { $nin: [...ACTIVE_CHECK] }, ...due },
      {
        $set: {
          ...scheduled,
          lastCheck: { id: checkId, status: "queued", trigger: input.trigger, queuedAt: now, creditsCharged: 0 },
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    );
    if (!claimed) throw new PromptWatchError("A check is already running for this watch.", "CONFLICT");

    try {
      await new BillingService(this.db, this.orgId).deductCredits(cost, "drift_monitor", {
        referenceId: checkId,
        attribution: {
          activityId: watch.quickCompareId.toString(),
          projectId: watch.projectId,
          teamId: watch.teamId ?? null,
          createdBy: input.actorId ?? watch.createdBy,
          models: [{ inferenceId: watch.model.inferenceId, displayName: watch.model.displayName, providerSlug: watch.model.providerSlug, credits: -cost, unitCredits: cost }],
        },
      });
    } catch (err) {
      const message = err instanceof CreditLimitReachedError
        ? `${err.usage.scope === "person" ? "The monthly credit limit of the person this watch counts toward" : `The monthly credit limit of the project "${err.usage.projectName}"`} is reached. The next scheduled check tries again.`
        : err instanceof InsufficientCreditsError
        ? "Not enough credits for this check. Top up to keep watching."
        : err instanceof Error ? err.message : "Could not charge for the check";
      await this.updateCheck(watch._id, checkId, { status: "failed", finishedAt: new Date(), errorMessage: message });
      throw err;
    }
    await this.updateCheck(watch._id, checkId, { creditsCharged: cost });

    const mockScenario = input.mockScenario ?? (inference.mode === "mock" ? DEFAULT_MOCK_SCENARIO : undefined);
    const payload: PromptCheckJobPayload = {
      organizationId: this.orgId.toHexString(),
      watchId: watch._id.toHexString(),
      checkId,
      ...(mockScenario ? { mockScenario } : {}),
    };
    try {
      const job = await new JobQueueRepository(this.db).enqueue({
        type: DRIFT_PROMPT_CHECK_JOB,
        payload,
        activeKey: promptCheckActiveKey(watch._id),
        maxAttempts: 2,
        logFields: {
          workflow: "drift_prompt_check",
          checkId,
          watchId: watch._id.toHexString(),
          comparisonId: watch.quickCompareId.toString(),
          runner: mockScenario ? "mock" : "live",
        },
      });
      await this.updateCheck(watch._id, checkId, { jobId: job._id });
    } catch (err) {
      await this.failCheck(watch._id, checkId, err instanceof Error ? err.message : "Could not queue the check");
      throw err;
    }
    return (await this.findById(watch._id))!;
  }

  async markRunning(watchId: ObjectId, checkId: string): Promise<PromptWatchDocument | null> {
    return this.col().findOneAndUpdate(
      { _id: watchId, organizationId: this.orgId, "lastCheck.id": checkId, "lastCheck.status": { $in: [...ACTIVE_CHECK] } },
      { $set: { "lastCheck.status": "running", updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  }

  /** Records a finished check. Below the threshold, raises (or refreshes) the watch's alert. */
  async recordResult(
    watchId: ObjectId,
    checkId: string,
    result: { text: string; similarity: number; embeddingModel: string; baselineEmbedding?: number[] },
  ): Promise<PromptWatchDocument | null> {
    const watch = await this.findById(watchId);
    if (!watch || watch.lastCheck?.id !== checkId) return null;
    const similarity = Math.round(result.similarity * 1000) / 1000;
    const changed = answerChanged(similarity, watch.similarityThreshold);
    let alertId: ObjectId | undefined;
    if (changed) alertId = await this.raiseAlert(watch, checkId, result.text, similarity, result.embeddingModel);
    const finishedAt = new Date();
    return this.col().findOneAndUpdate(
      { _id: watchId, organizationId: this.orgId, "lastCheck.id": checkId },
      {
        $set: {
          "lastCheck.status": changed ? "changed" : "same",
          "lastCheck.text": result.text,
          "lastCheck.similarity": similarity,
          "lastCheck.embeddingModel": result.embeddingModel,
          "lastCheck.finishedAt": finishedAt,
          ...(alertId ? { "lastCheck.alertId": alertId } : {}),
          ...(result.baselineEmbedding
            ? { "baseline.embedding": result.baselineEmbedding, "baseline.embeddingModel": result.embeddingModel }
            : {}),
          updatedAt: finishedAt,
        },
      },
      { returnDocument: "after" },
    );
  }

  /** Marks the check failed and gives its credits back, once. */
  async failCheck(watchId: ObjectId, checkId: string, message: string): Promise<void> {
    const failed = await this.col().findOneAndUpdate(
      { _id: watchId, organizationId: this.orgId, "lastCheck.id": checkId, "lastCheck.refunded": { $ne: true } },
      {
        $set: {
          "lastCheck.status": "failed",
          "lastCheck.errorMessage": message,
          "lastCheck.finishedAt": new Date(),
          "lastCheck.refunded": true,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "before" },
    );
    const charged = failed?.lastCheck?.creditsCharged ?? 0;
    if (!failed || charged <= 0) return;
    await new BillingService(this.db, this.orgId).addCredits(charged, "refund", {
      referenceId: checkId,
      attribution: {
        activityId: failed.quickCompareId.toString(),
        projectId: failed.projectId,
        teamId: failed.teamId ?? null,
        createdBy: await chargedTo(this.db, this.orgId, checkId),
        spendReason: "drift_monitor",
      },
    });
  }

  /** The last check's answer becomes the baseline, and the watch's open alert is resolved. */
  async acceptLatest(quickCompareId: ObjectId, ctx: PromptWatchContext): Promise<PromptWatchDocument> {
    const watch = await this.findByComparison(quickCompareId);
    if (!watch) throw new PromptWatchError("This comparison is not watched", "NOT_FOUND");
    const latest = watch.lastCheck;
    if (!latest?.text || (latest.status !== "changed" && latest.status !== "same")) {
      throw new PromptWatchError("There is no checked answer to accept yet.");
    }
    const now = new Date();
    const updated = await this.col().findOneAndUpdate(
      { _id: watch._id, organizationId: this.orgId, "lastCheck.id": latest.id },
      { $set: { baseline: { text: latest.text, capturedAt: now, source: "check" }, "lastCheck.acceptedAt": now, updatedAt: now } },
      { returnDocument: "after" },
    );
    if (!updated) throw new PromptWatchError("A newer check started. Try again when it finishes.", "CONFLICT");
    await this.db.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION).updateMany(
      { organizationId: this.orgId, promptWatchId: watch._id, type: "output_changed", status: { $in: ["new", "acknowledged"] } },
      { $set: { status: "resolved", resolvedBy: ctx.actorId, resolvedAt: now, updatedAt: now } },
    );
    await this.audit.log(createAuditEntry({
      organizationId: this.orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "drift.prompt_watch.accept",
      resourceType: "quickCompare",
      resourceId: quickCompareId,
      after: { watchId: watch._id.toString(), checkId: latest.id, similarity: latest.similarity },
      headers: ctx.headers,
    }));
    return updated;
  }

  private async raiseAlert(
    watch: PromptWatchDocument,
    checkId: string,
    latestText: string,
    similarity: number,
    embeddingModel: string,
  ): Promise<ObjectId> {
    const repo = new DriftRepository(this.db, this.orgId);
    // One alert per watch and baseline: later checks refresh it until the baseline changes.
    const dedupeKey = `output_changed:${watch._id.toString()}:${watch.baseline.capturedAt.getTime()}`;
    const outputComparison = {
      choiceName: watch.choiceName,
      baselineText: watch.baseline.text,
      latestText,
      similarity,
      threshold: watch.similarityThreshold,
      embeddingModel,
      checkId,
    };
    const message = `"${watch.choiceName}": ${watch.model.displayName} answered differently (similarity ${similarity.toFixed(2)}, below ${watch.similarityThreshold.toFixed(2)}).`;
    const now = new Date();
    const config = await repo.getConfig();
    await createAlert(
      this.db,
      repo,
      {
        organizationId: this.orgId,
        type: "output_changed",
        source: "comparison",
        projectId: watch.projectId,
        quickCompareId: watch.quickCompareId,
        promptWatchId: watch._id,
        teamId: watch.teamId ?? null,
        currentModelId: watch.model.inferenceId,
        message,
        dedupeKey,
        outputComparison,
        eligibilityEvidence: [],
        confidence: 1,
        dataQuality: "complete",
        severity: "warning",
        detectedAt: now,
      },
      config.notifyInApp,
      watch.createdBy,
    );
    const alert = await this.db
      .collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId, dedupeKey },
        { $set: { outputComparison, message, updatedAt: now } },
        { returnDocument: "after" },
      );
    return alert!._id;
  }

  private async updateCheck(watchId: ObjectId, checkId: string, set: Partial<PromptCheck>): Promise<void> {
    await this.col().updateOne(
      { _id: watchId, organizationId: this.orgId, "lastCheck.id": checkId },
      { $set: { ...Object.fromEntries(Object.entries(set).map(([key, value]) => [`lastCheck.${key}`, value])), updatedAt: new Date() } },
    );
  }
}
