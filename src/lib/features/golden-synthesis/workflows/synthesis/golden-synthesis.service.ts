import { chargedTo } from "../../../billing/workflows/accounts/credit-limits";
import { safeFileName } from "../../../../modules/file-storage/safe-file-name";
import { describePiiTotals, scanTexts, type PiiType } from "../../../golden-datasets/workflows/datasets/pii-scan";
import { getPiiPolicy } from "../../../golden-datasets/workflows/datasets/pii-policy";
import { randomUUID } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { features, inference, jobStatus } from "../../../../config";
import { resolvePlatformModel } from "../../../../modules/platform-models/platform-models";
import type { RunModelSnapshot } from "../../../../modules/platform-models/run-model";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { BillingService } from "../../../billing/workflows/accounts/billing.service";
import { CREDIT_USAGE_RECORDS_COLLECTION, CreditLimitReachedError, InsufficientCreditsError, type CreditUsageRecordDocument } from "../../../billing/workflows/accounts/billing.schema";
import {
  assertGenerationAffordable,
  GENERATION_CREDIT_REASON,
  GenerationCreditsError,
  warnIfNearBudget,
} from "../../../../modules/ai-defaults/ai-defaults";
import {
  CREDIT_COSTS,
  estimateSynthesisCredits,
} from "../../../billing/workflows/accounts/credit-costs";
import { getFileStorageProvider } from "../../../../modules/file-storage";
import {
  DatasetFormatError,
  DatasetLimitError,
  DatasetNameConflictError,
  DatasetNotFoundError,
  DatasetStorageLimitError,
  type GoldenDatasetDocument,
  type GoldenDatasetSample,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { workflowErrorFields, workflowLog } from "../../../../shared/workflow-log";
import { GOLDEN_SYNTHESIS_JOB, goldenSynthesisActiveKey, type GoldenSynthesisJobPayload } from "./synthesis-job.schema";
import type { SourceDocument, SynthesisResult } from "./synthesis-runner";
import { DatasetSourceDocumentRepository } from "./dataset-source-document.repository";
import { mapSynthesisDraft, normalizeSynthesisDraft, synthesisMetadataFor } from "./synthesis-draft";
import { GoldenSynthesisJobRepository, SAVE_CLAIM_MS } from "./golden-synthesis-job.repository";
import { CaseFileService, isImageMimeType } from "../../../golden-datasets/workflows/case-files/case-files";
import { criteriaList, datasetTaskTypeLabel, DATASET_CRITERIA_MAX, type DatasetField } from "../../../../dataset-task-types";
import { applyReviewEdits, finishReviewed, type ReviewPatch } from "./review-edits";
import { IMAGE_PREFILL_MAX, extractionPromptFor, imageDraftSample } from "./image-prefill";
import {
  isAllowedDocumentUpload,
  CASE_CONTEXT_MAX,
  CASE_DRAFT_MAX,
  CASE_EXISTING_CHARS,
  CASE_EXISTING_MAX,
  CASE_PROMPT_MAX,
  CRITERIA_DESCRIPTION_MAX,
  DRAFT_ONLY_SYNTHESIS_MODES,
  DEFAULT_SYNTHESIS_OPTIONS,
  DocumentUploadError,
  type CreateSynthesisJobInput,
  type GoldenSynthesisJobDocument,
  type SynthesisJobStatus,
  type SynthesisMode,
  SynthesisJobInvalidStateError,
  SynthesisJobNotFoundError,
  SynthesisReviewConflictError,
  SourceDocumentNotFoundError,
} from "./golden-synthesis.schema";

interface SynthesisContext {
  headers: Headers;
  actorId: ObjectId;
}

export class GoldenSynthesisService {
  private jobRepo: GoldenSynthesisJobRepository;
  private docRepo: DatasetSourceDocumentRepository;
  private auditRepo: AuditLogRepository;
  private queueRepo?: JobQueueRepository;

  /** Built on first use, so a service that never queues doesn't touch the collection. */
  private get queue(): JobQueueRepository {
    this.queueRepo ??= new JobQueueRepository(this.db);
    return this.queueRepo;
  }

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.jobRepo = new GoldenSynthesisJobRepository(db, orgId);
    this.docRepo = new DatasetSourceDocumentRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  assertFeatureEnabled(): void {
    if (!features.goldenSynthesis) {
      throw new SynthesisJobInvalidStateError(
        "Golden synthesis is not enabled for this environment",
      );
    }
  }

  async uploadDocument(
    input: {
      teamId: ObjectId | null;
      fileName: string;
      mimeType: string;
      data: Buffer;
    },
    ctx: SynthesisContext,
  ) {
    this.assertFeatureEnabled();

    if (!isAllowedDocumentUpload(input.fileName, input.mimeType)) {
      throw new DocumentUploadError(`Unsupported file type: ${input.mimeType || input.fileName}`);
    }

    const storage = getFileStorageProvider();
    const key = `${randomUUID()}-${safeFileName(input.fileName)}`;
    const ref = await storage.put(this.orgId.toString(), key, input.data, {
      mimeType: input.mimeType,
      originalName: input.fileName,
      sizeBytes: input.data.length,
    });

    const doc = await this.docRepo.create({
      organizationId: this.orgId,
      teamId: input.teamId,
      createdBy: ctx.actorId,
      originalName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.data.length,
      storageProvider: ref.storageProvider,
      storageKey: ref.storageKey,
      status: "uploaded",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.document.uploaded",
        resourceType: "datasetSourceDocument",
        resourceId: doc._id,
        after: { originalName: doc.originalName, mimeType: doc.mimeType },
        headers: ctx.headers,
      }),
    );

    return doc;
  }

  async createJob(input: CreateSynthesisJobInput, ctx: SynthesisContext) {
    this.assertFeatureEnabled();

    const options = {
      ...DEFAULT_SYNTHESIS_OPTIONS,
      ...input.options,
    };

    if (
      REVIEWED_MODES.includes(input.mode) &&
      !input.allowTakenName &&
      (await new GoldenDatasetService(this.db, this.orgId).nameTaken(new ObjectId(input.projectId), input.name))
    ) {
      throw new SynthesisJobInvalidStateError(`A dataset in this project is already called "${input.name.trim()}". Choose another name.`);
    }

    const images = input.mode === "from_images" ? await this.imageTarget(input) : null;
    const documentIds = images
      ? images.fileIds
      : (input.documentIds?.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id)) ?? []);

    const criteriaDescription = input.mode === "draft_criteria" ? criteriaDescriptionOf(input) : undefined;
    const caseDraft = input.mode === "draft_cases" ? caseDraftOf(input) : undefined;
    const draftOnly = DRAFT_ONLY_SYNTHESIS_MODES.includes(input.mode);
    if (input.mode === "from_contexts") {
      if (!input.contexts || input.contexts.length === 0) {
        throw new SynthesisJobInvalidStateError("At least one context group is required");
      }
    } else if (!draftOnly && documentIds.length === 0) {
      throw new SynthesisJobInvalidStateError("At least one document is required");
    }

    let contextPii: Partial<Record<PiiType, number>> | undefined;
    // Pasted text goes to a model, so it is scanned before anything is sent.
    const pasted = input.mode === "from_contexts"
      ? (input.contexts ?? []).flat()
      : criteriaDescription
        ? [criteriaDescription]
        : caseDraft
          ? [caseDraft.casePrompt, caseDraft.caseContext ?? "", ...(caseDraft.caseExisting ?? [])].filter(Boolean)
          : [];
    if (pasted.length > 0) {
      const totals = scanTexts(pasted);
      if (Object.keys(totals).length > 0) {
        if ((await getPiiPolicy(this.db, this.orgId)).requireCleanScan) {
          throw new SynthesisJobInvalidStateError(
            `The pasted text holds personal data (${describePiiTotals(totals)}), and your organization requires a clean scan. Remove or mask it, then try again.`,
          );
        }
        contextPii = totals;
      }
    }

    const contextCount =
      input.mode === "from_contexts" ? (input.contexts?.length ?? 0) : documentIds.length;

    // Generation is charged on commit; drafted cases when the draft is ready. Criteria drafts are free.
    const creditsEstimated = caseDraft
      ? caseDraft.caseCount * CREDIT_COSTS.goldenSynthesisPerGolden
      : draftOnly
        ? 0
        : estimateSynthesisCredits({
            contextCount,
            documentCount: documentIds.length,
            maxGoldensPerContext: images ? 1 : options.maxGoldensPerContext,
          });
    try {
      await assertGenerationAffordable(this.db, this.orgId, creditsEstimated, {
        userId: ctx.actorId,
        projectId: input.projectId ? new ObjectId(input.projectId) : null,
      });
    } catch (err) {
      if (err instanceof GenerationCreditsError) throw new SynthesisJobInvalidStateError(err.message);
      throw err;
    }

    const fromFiles = input.mode === "from_documents" || input.mode === "from_images";
    if (fromFiles && (await this.docRepo.findByIds(documentIds)).length !== documentIds.length) {
      throw new SourceDocumentNotFoundError("one or more documents");
    }

    const mock = inference.mode === "mock";
    const resolved = await resolvePlatformModel(this.db, synthesisUseCase(input.mode), this.orgId);
    const modelSnapshot: RunModelSnapshot = {
      requestedInferenceId: resolved.inferenceId,
      displayName: resolved.displayName,
      providerSlug: resolved.providerSlug,
      runner: mock ? "mock" : "live",
    };

    const job = await this.jobRepo.create({
      organizationId: this.orgId,
      teamId: images
        ? images.teamId
        : input.teamId && input.teamId.trim() !== ""
          ? new ObjectId(input.teamId)
          : null,
      createdBy: ctx.actorId,
      status: "queued",
      provider: input.provider ?? "deepeval",
      model: modelSnapshot,
      mode: input.mode,
      options,
      contexts: input.contexts,
      ...(contextPii ? { contextPii } : {}),
      documentIds: documentIds.length > 0 ? documentIds : undefined,
      draftSamples: [],
      progress: 0,
      creditsEstimated,
      creditsCharged: 0,
      datasetName: images ? images.name : input.name.trim() || undefined,
      datasetDescription: input.description?.trim(),
      projectId: new ObjectId(input.projectId),
      ...(images
        ? { targetDatasetId: images.datasetId, fieldSchema: images.fieldSchema, extractionPrompt: images.prompt }
        : {}),
      ...(criteriaDescription
        ? { criteriaDescription }
        : {}),
      ...(caseDraft ?? {}),
      ...(draftOnly && input.taskType ? { taskLabel: datasetTaskTypeLabel(input.taskType) ?? undefined } : {}),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    if (documentIds.length > 0) {
      await this.docRepo.linkToJob(documentIds, job._id);
    }

    const log = workflowLog("synthesis", {
      step: "service.createJob",
      orgId: this.orgId.toString(),
      userId: ctx.actorId.toString(),
      synthesisJobId: job._id.toString(),
    });
    const details = { mode: job.mode, creditsEstimated, documentCount: documentIds.length, mock };
    let queued;
    try {
      queued = await this.queue.enqueue<GoldenSynthesisJobPayload>({
        type: GOLDEN_SYNTHESIS_JOB,
        payload: { organizationId: this.orgId.toString(), synthesisJobId: job._id.toString(), mock },
        activeKey: goldenSynthesisActiveKey(job._id.toString()),
        maxAttempts: 2,
        logFields: { workflow: "synthesis", synthesisJobId: job._id.toString(), ...details },
      });
    } catch (err) {
      log.error(workflowErrorFields(err), "synthesis enqueue failed");
      await this.markJobFailed(job._id, "The job could not be started. Try again.");
      throw err;
    }
    log.info({ jobId: queued._id.toHexString(), ...details }, "synthesis job queued");
    job.executionJobId = queued._id.toHexString();
    await this.jobRepo.update(job._id, { executionJobId: job.executionJobId });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.synthesis.started",
        resourceType: "goldenSynthesisJob",
        resourceId: job._id,
        after: { mode: job.mode, provider: job.provider },
        headers: ctx.headers,
      }),
    );

    return job;
  }

  /**
   * The job as stored. A job still running is checked against its queued job: when that is
   * gone (the worker lost it), the synthesis job is failed.
   */
  async reconcileWithJob(jobId: ObjectId): Promise<GoldenSynthesisJobDocument> {
    const job = await this.jobRepo.findById(jobId);
    if (!job) throw new SynthesisJobNotFoundError(jobId.toString());
    if (!isRunning(job.status)) return job;
    // A job just saved may not be queued yet; give it the poll interval.
    if (Date.now() - job.updatedAt.getTime() < jobStatus.pollIntervalMs) return job;
    if (await this.queue.getActiveByKey(goldenSynthesisActiveKey(jobId.toString()))) return job;
    await this.markJobFailed(jobId, "The synthesis job stopped before it finished. Try again.");
    return (await this.jobRepo.findById(jobId)) ?? job;
  }

  /** The job for a worker to run, or null when it is no longer running (cancelled, finished). */
  async loadForRun(jobId: ObjectId): Promise<GoldenSynthesisJobDocument | null> {
    const job = await this.jobRepo.findById(jobId);
    return job && isRunning(job.status) ? job : null;
  }

  /** The job's uploaded documents, in the order they were chosen. */
  async sourceDocuments(job: GoldenSynthesisJobDocument): Promise<SourceDocument[]> {
    const ids = job.documentIds ?? [];
    const docs = new Map((await this.docRepo.findByIds(ids)).map((doc) => [doc._id.toString(), doc]));
    return ids.flatMap((id) => {
      const doc = docs.get(id.toString());
      return doc ? [{ id: doc._id.toString(), name: doc.originalName, mimeType: doc.mimeType }] : [];
    });
  }

  /** A source document's bytes, read from storage. */
  async readSourceDocument(documentId: string): Promise<Buffer> {
    const doc = ObjectId.isValid(documentId) ? await this.docRepo.findById(new ObjectId(documentId)) : null;
    if (!doc) throw new SourceDocumentNotFoundError(documentId);
    return getFileStorageProvider().read({
      storageProvider: doc.storageProvider,
      storageKey: doc.storageKey,
      mimeType: doc.mimeType,
      originalName: doc.originalName,
      sizeBytes: doc.sizeBytes,
    });
  }

  async recordProgress(jobId: ObjectId, status: "parsing" | "generating", progress: number): Promise<void> {
    await this.jobRepo.updateWhileRunning(jobId, { status, progress });
  }

  /** Stores a finished run's drafts, and charges a case draft. Ignored once the job has ended. */
  async recordResult(jobId: ObjectId, result: SynthesisResult): Promise<GoldenSynthesisJobDocument | null> {
    const job = await this.loadForRun(jobId);
    if (!job) return this.jobRepo.findById(jobId);
    if (job.mode === "draft_criteria") {
      const draftCriteria = criteriaList("draftCriteria" in result ? result.draftCriteria : []).slice(0, DATASET_CRITERIA_MAX);
      if (draftCriteria.length === 0) {
        await this.markJobFailed(jobId, "The model did not draft any criteria. Try describing a good answer in more detail.");
      } else {
        await this.jobRepo.claimReadyForReview(jobId, { draftCriteria, progress: 1, creditsCharged: 0 });
      }
      return (await this.jobRepo.findById(jobId))!;
    }
    const metadata = synthesisMetadataFor(jobId.toString(), job.provider, job.model);
    if (job.mode === "draft_cases") {
      const draftSamples = draftsOf(result)
        .slice(0, CASE_DRAFT_MAX)
        .map((draft, index) => mapSynthesisDraft(draft, `${jobId}:${index + 1}`, metadata));
      if (draftSamples.length === 0) {
        await this.markJobFailed(jobId, "The model did not draft any cases. Try again, or write them yourself.");
        return (await this.jobRepo.findById(jobId))!;
      }
      const creditsCharged = draftSamples.length * CREDIT_COSTS.goldenSynthesisPerGolden;
      if (await this.jobRepo.claimReadyForReview(jobId, { draftSamples, progress: 1, creditsCharged })) {
        try {
          await new BillingService(this.db, this.orgId).deductCredits(
            creditsCharged,
            GENERATION_CREDIT_REASON,
            {
              referenceId: jobId.toString(),
              attribution: { activityId: jobId.toString(), teamId: job.teamId, projectId: job.projectId ?? null, createdBy: job.createdBy },
            },
            { actorId: job.createdBy, headers: new Headers() },
          );
          await warnIfNearBudget(this.db, this.orgId);
        } catch (err) {
          if (!(err instanceof InsufficientCreditsError)) throw err;
          await this.jobRepo.setStatus(jobId, "failed", {
            draftSamples: [],
            creditsCharged: 0,
            errorMessage: err instanceof CreditLimitReachedError
              ? err.message
              : "Your organization ran out of credits while drafting. Top up in Settings → Billing, or write the cases yourself.",
          });
        }
      }
      return (await this.jobRepo.findById(jobId))!;
    }
    const files = job.mode === "from_images" ? await this.imageFiles(job.documentIds ?? []) : null;
    const draftSamples = draftsOf(result).map((draft, index) => {
      const id = `${jobId}:${index + 1}`;
      const file = files && draft.documentId ? files.get(draft.documentId) : undefined;
      return file ? imageDraftSample(draft, id, file, metadata) : mapSynthesisDraft(draft, id, metadata);
    });

    // An image that couldn't be read isn't charged.
    const unread = draftsOf(result).filter((draft) => draft.unread).length;
    const creditsCharged =
      (draftSamples.length - unread) * CREDIT_COSTS.goldenSynthesisPerGolden +
      ((job.documentIds?.length ?? 0) - unread) * CREDIT_COSTS.goldenSynthesisPerDocument;

    // Atomic, so a cancel that lands while this runs is kept.
    await this.jobRepo.claimReadyForReview(jobId, { draftSamples, progress: 1, creditsCharged });
    return (await this.jobRepo.findById(jobId))!;
  }

  async recordFailure(jobId: ObjectId, errorMessage?: string): Promise<void> {
    if (await this.loadForRun(jobId)) await this.markJobFailed(jobId, errorMessage ?? "Synthesis failed");
  }

  async recordCancelled(jobId: ObjectId): Promise<void> {
    if (await this.loadForRun(jobId)) await this.jobRepo.setStatus(jobId, "cancelled");
  }

  /**
   * Saves a ready job's cases and charges for them, once: a save that fails gives the credits
   * back, and a second save at the same moment is refused. Without `samples` the stored drafts are
   * saved, less the ones removed while checking; image batches always do that. `revision` is the
   * last change the person saw, so a save never takes in changes made elsewhere unseen.
   */
  async commitJob(
    jobId: ObjectId,
    samples: GoldenDatasetSample[] | null,
    ctx: SynthesisContext,
    revision?: number,
  ): Promise<GoldenDatasetDocument> {
    let job = await this.reconcileWithJob(jobId);
    if (job.mode === "draft_criteria") {
      throw new SynthesisJobInvalidStateError("A criteria draft is saved on its dataset, not committed");
    }
    if (job.mode === "draft_cases") {
      throw new SynthesisJobInvalidStateError("Drafted cases are saved with the dataset form, not committed");
    }
    if (job.status !== "ready_for_review") {
      throw new SynthesisJobInvalidStateError(
        `Job must be ready_for_review to commit (current: ${job.status})`,
      );
    }
    const claimed = await this.jobRepo.claimSave(jobId);
    if (!claimed) throw new SynthesisJobInvalidStateError("These records are already being saved.");
    job = claimed;

    let stamped: GoldenDatasetSample[];
    let dataset: GoldenDatasetDocument;
    try {
      if (revision !== undefined && revision !== (job.reviewRevision ?? 0)) throw new SynthesisReviewConflictError();
      const rows = rowsToSave(job, samples);
      if (job.mode !== "from_images") job = { ...job, creditsCharged: reviewedCredits(rows.length, job.documentIds?.length ?? 0) };
      const metadata = synthesisMetadataFor(
        jobId.toString(), job.provider, job.model, job.completedAt?.toISOString(),
      );
      stamped = rows.map((sample) => ({
        ...sample,
        metadata: { ...sample.metadata, synthesis: { ...metadata, ...(couldNotRead(sample) ? { unread: true } : {}) } },
      }));
      await this.chargeOnce(job, ctx);
      dataset = await this.saveCases(job, stamped, ctx);
    } catch (err) {
      await this.refundUnsaved(job);
      await this.jobRepo.releaseSave(jobId, saveFailureMessage(err));
      throw err;
    }
    await warnIfNearBudget(this.db, this.orgId);

    await this.jobRepo.setStatus(jobId, "committed", {
      resultDatasetId: dataset._id,
      resultVersion: dataset.currentVersion,
      creditsCharged: job.creditsCharged,
      draftSamples: stamped,
    });
    if (job.documentIds?.length) {
      await this.docRepo.linkToDataset(job.documentIds, dataset._id);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.synthesis.committed",
        resourceType: "goldenSynthesisJob",
        resourceId: job._id,
        after: { datasetId: dataset._id.toString(), sampleCount: stamped.length },
        headers: ctx.headers,
      }),
    );

    return dataset;
  }

  /** Stores what a person changed while checking the questions, so it is there when they come back. */
  async saveReview(jobId: ObjectId, revision: number, patch: ReviewPatch): Promise<{ revision: number; nameTaken: boolean }> {
    const job = await this.jobRepo.findById(jobId);
    if (!job) throw new SynthesisJobNotFoundError(jobId.toString());
    if (!REVIEWED_MODES.includes(job.mode) || job.status !== "ready_for_review") {
      throw new SynthesisJobInvalidStateError("These questions can't be changed any more.");
    }
    const samples = job.draftSamples.map((draft, index) => normalizeSynthesisDraft(draft, `${jobId}:${index + 1}`));
    const edited = applyReviewEdits(samples, job.removedIds ?? [], patch.edits);
    // Compares the revision again as it writes, so nothing made in between is lost.
    const saved = await this.jobRepo.saveReview(jobId, revision, {
      draftSamples: edited.samples,
      removedIds: edited.removedIds,
      ...(patch.name !== undefined ? { datasetName: patch.name } : {}),
      ...(patch.description !== undefined ? { datasetDescription: patch.description } : {}),
    });
    if (!saved) throw new SynthesisReviewConflictError();
    return { revision: revision + 1, nameTaken: await this.reviewNameTaken(saved) };
  }

  /** What the review screen needs besides the drafts, or null when the job isn't at that step. */
  async reviewState(job: GoldenSynthesisJobDocument) {
    if (!REVIEWED_MODES.includes(job.mode) || job.status !== "ready_for_review") return null;
    return {
      revision: job.reviewRevision ?? 0,
      removedIds: job.removedIds ?? [],
      description: job.datasetDescription ?? "",
      nameTaken: await this.reviewNameTaken(job),
      documentCount: job.documentIds?.length ?? 0,
      requestedCount: (job.documentIds?.length ?? job.contexts?.length ?? 0) * job.options.maxGoldensPerContext,
    };
  }

  private async reviewNameTaken(job: GoldenSynthesisJobDocument): Promise<boolean> {
    if (!job.projectId || !job.datasetName) return false;
    return new GoldenDatasetService(this.db, this.orgId).nameTaken(job.projectId, job.datasetName);
  }

  /** Starts a failed generation again from the same text or documents, in place of the failed one. */
  async retryJob(jobId: ObjectId, ctx: SynthesisContext): Promise<GoldenSynthesisJobDocument> {
    const job = await this.jobRepo.findById(jobId);
    if (!job) throw new SynthesisJobNotFoundError(jobId.toString());
    if (!REVIEWED_MODES.includes(job.mode) || job.status !== "failed") {
      throw new SynthesisJobInvalidStateError("Only a failed generation can be tried again.");
    }
    const started = await this.createJob(
      {
        mode: job.mode,
        provider: job.provider,
        options: job.options,
        contexts: job.contexts,
        documentIds: job.documentIds?.map(String),
        name: job.datasetName ?? "Generated dataset",
        allowTakenName: true,
        description: job.datasetDescription,
        teamId: job.teamId?.toString() ?? null,
        projectId: job.projectId!.toString(),
      },
      ctx,
    );
    await this.jobRepo.cancel(jobId);
    return started;
  }

  /**
   * Adds a finished image batch to its dataset, from the worker, as the person who started it.
   * Never throws for a save that failed: the reason stays on the job, and the read values too.
   */
  async savePrefilled(jobId: ObjectId): Promise<void> {
    const job = await this.jobRepo.findById(jobId);
    if (job?.mode !== "from_images" || job.status !== "ready_for_review") return;
    try {
      await this.commitJob(jobId, null, { actorId: job.createdBy, headers: new Headers() });
    } catch (err) {
      workflowLog("synthesis", { step: "service.savePrefilled", orgId: this.orgId.toString(), synthesisJobId: jobId.toString() })
        .warn(workflowErrorFields(err), "image batch not added");
    }
  }

  /** True when an image batch was read but not added, and nothing is adding it now. */
  async needsSave(job: GoldenSynthesisJobDocument): Promise<boolean> {
    if (job.mode !== "from_images" || job.status !== "ready_for_review") return false;
    if (job.savingAt && Date.now() - job.savingAt.getTime() < SAVE_CLAIM_MS) return false;
    return !(await this.queue.getActiveByKey(goldenSynthesisActiveKey(job._id.toString())));
  }

  private async saveCases(job: GoldenSynthesisJobDocument, samples: GoldenDatasetSample[], ctx: SynthesisContext) {
    const datasetService = new GoldenDatasetService(this.db, this.orgId);
    if (!job.targetDatasetId) {
      return datasetService.createDataset(
        {
          projectId: job.projectId?.toString() ?? "",
          name: job.datasetName?.trim() ?? "Synthesized dataset",
          description: job.datasetDescription?.trim() || undefined,
          format: "json",
          // Generated questions always come with the text they were written from.
          taskType: "document_qa",
        },
        samples,
        ctx,
      );
    }
    // An earlier save that was cut off may have added them already.
    const dataset = await datasetService.getDataset(job.targetDatasetId);
    if (!dataset) throw new DatasetNotFoundError(job.targetDatasetId.toString());
    if (dataset.currentVersion > 0) {
      const found = await datasetService.getVersionSamples(dataset._id, dataset.currentVersion, 0, 100, samples[0]!.id);
      if (found.samples.some((sample) => sample.id === samples[0]!.id)) return dataset;
    }
    return datasetService.appendSamples(job.targetDatasetId, samples, ctx);
  }

  /** Credits this job has been charged and not given back. */
  private async netCharge(jobId: ObjectId): Promise<number> {
    const [row] = await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .aggregate<{ net: number }>([
        { $match: { organizationId: this.orgId, referenceId: jobId.toString() } },
        { $group: { _id: null, net: { $sum: "$amount" } } },
      ])
      .toArray();
    return Math.max(0, -(row?.net ?? 0));
  }

  private async chargeOnce(job: GoldenSynthesisJobDocument, ctx: SynthesisContext): Promise<void> {
    if (job.creditsCharged <= 0 || (await this.netCharge(job._id)) > 0) return;
    await new BillingService(this.db, this.orgId).deductCredits(
      job.creditsCharged,
      GENERATION_CREDIT_REASON,
      {
        referenceId: job._id.toString(),
        attribution: {
          activityId: job._id.toString(),
          teamId: job.teamId,
          projectId: job.projectId ?? null,
          createdBy: ctx.actorId,
        },
      },
      ctx,
    );
  }

  private async refundUnsaved(job: GoldenSynthesisJobDocument): Promise<void> {
    const charged = await this.netCharge(job._id);
    if (charged <= 0) return;
    await new BillingService(this.db, this.orgId).addCredits(charged, "refund", {
      referenceId: job._id.toString(),
      attribution: {
        activityId: job._id.toString(),
        teamId: job.teamId,
        projectId: job.projectId ?? null,
        createdBy: (await chargedTo(this.db, this.orgId, job._id.toString())) ?? job.createdBy,
        spendReason: GENERATION_CREDIT_REASON,
      },
    });
  }

  async cancelJob(jobId: ObjectId, ctx: SynthesisContext): Promise<void> {
    const job = await this.jobRepo.findById(jobId);
    if (!job) throw new SynthesisJobNotFoundError(jobId.toString());

    if (!(await this.jobRepo.cancel(jobId))) {
      throw new SynthesisJobInvalidStateError("Too late to cancel: the records are already being saved.");
    }
    const queued = await this.queue.getActiveByKey(goldenSynthesisActiveKey(jobId.toString()));
    if (queued) await this.queue.requestCancel(queued._id);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.synthesis.cancelled",
        resourceType: "goldenSynthesisJob",
        resourceId: job._id,
        headers: ctx.headers,
      }),
    );
  }

  async getJob(jobId: ObjectId): Promise<GoldenSynthesisJobDocument> {
    const job = await this.reconcileWithJob(jobId);
    return {
      ...job,
      draftSamples: job.draftSamples.map((draft, index) =>
        normalizeSynthesisDraft(draft, `${jobId}:${index + 1}`),
      ),
    };
  }

  /**
   * Checks a batch of document images against its target dataset: a field extraction dataset
   * with fields, and up to IMAGE_PREFILL_MAX uploaded images of this organisation.
   */
  private async imageTarget(input: CreateSynthesisJobInput): Promise<{
    datasetId: ObjectId;
    teamId: ObjectId | null;
    name: string;
    fieldSchema: DatasetField[];
    prompt: string;
    fileIds: ObjectId[];
  }> {
    if ((await getPiiPolicy(this.db, this.orgId)).requireCleanScan) {
      throw new SynthesisJobInvalidStateError(IMAGES_NEED_SCAN_MESSAGE);
    }
    if (!input.datasetId || !ObjectId.isValid(input.datasetId)) {
      throw new SynthesisJobInvalidStateError("Choose the dataset to add the documents to");
    }
    const datasetService = new GoldenDatasetService(this.db, this.orgId);
    const dataset = await datasetService.getDataset(new ObjectId(input.datasetId)).catch(() => null);
    if (!dataset || dataset.projectId.toString() !== input.projectId) {
      throw new SynthesisJobInvalidStateError("The dataset was not found");
    }
    const fieldSchema = dataset.fieldSchema ?? [];
    if (dataset.taskType !== "field_extraction" || fieldSchema.length === 0) {
      throw new SynthesisJobInvalidStateError("Pre-filling needs a field extraction dataset with its fields set");
    }
    const ids = [...new Set(input.fileIds ?? [])];
    if (ids.length === 0) throw new SynthesisJobInvalidStateError("Add at least one document image");
    if (ids.length > IMAGE_PREFILL_MAX) {
      throw new SynthesisJobInvalidStateError(`Add at most ${IMAGE_PREFILL_MAX} images at a time`);
    }
    const caseFiles = new CaseFileService(this.db, this.orgId);
    for (const id of ids) {
      const file = await caseFiles.find(id);
      if (!file || !isImageMimeType(file.mimeType)) {
        throw new SynthesisJobInvalidStateError("One of the images is missing, expired or not an image");
      }
    }
    const existing = dataset.currentVersion > 0
      ? (await datasetService.getVersionSamples(dataset._id, dataset.currentVersion, 0, 20)).samples.map((sample) => sample.input)
      : [];
    return {
      datasetId: dataset._id,
      teamId: dataset.teamId,
      name: dataset.name,
      fieldSchema,
      prompt: extractionPromptFor(fieldSchema, existing),
      fileIds: ids.map((id) => new ObjectId(id)),
    };
  }

  private async imageFiles(ids: ObjectId[]): Promise<Map<string, { fileId: string; name: string; mimeType: string }>> {
    const docs = await this.docRepo.findByIds(ids);
    return new Map(docs.map((doc) => [doc._id.toString(), { fileId: doc._id.toString(), name: doc.originalName, mimeType: doc.mimeType }]));
  }

  private async markJobFailed(
    jobId: ObjectId,
    errorMessage?: string,
    progress?: number,
  ): Promise<void> {
    const current = await this.jobRepo.findById(jobId);
    errorMessage = errorMessage === "model_required" ? MODEL_REQUIRED_MESSAGE : errorMessage;
    await this.jobRepo.setStatus(jobId, "failed", {
      ...(errorMessage ? { errorMessage } : {}),
      ...(progress != null ? { progress } : {}),
    });
    if (current?.status === "failed") return;
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: null, type: "system" },
        action: "dataset.synthesis.failed",
        resourceType: "goldenSynthesisJob",
        resourceId: jobId,
        after: { status: "failed" },
        headers: new Headers(),
      }),
    );
  }
}

const RUNNING_STATUSES: readonly SynthesisJobStatus[] = ["queued", "parsing", "generating"];

function isRunning(status: SynthesisJobStatus): boolean {
  return RUNNING_STATUSES.includes(status);
}

/** Modes whose questions a person checks, then saves as a new dataset. */
const REVIEWED_MODES: readonly SynthesisMode[] = ["from_contexts", "from_documents"];

/** Generated questions are charged for the ones kept, plus the documents read for them. */
function reviewedCredits(kept: number, documents: number): number {
  return estimateSynthesisCredits({ contextCount: kept, documentCount: documents, maxGoldensPerContext: 1 });
}

/** The records a save stores, or why it can't. */
function rowsToSave(job: GoldenSynthesisJobDocument, samples: GoldenDatasetSample[] | null): GoldenDatasetSample[] {
  if (job.mode === "from_images") return job.draftSamples as GoldenDatasetSample[];
  const removed = new Set(job.removedIds ?? []);
  const rows = (
    samples ??
    job.draftSamples
      .map((draft, index) => normalizeSynthesisDraft(draft, `${job._id}:${index + 1}`))
      .filter((sample) => !removed.has(sample.id))
  ).map(finishReviewed);
  if (rows.length === 0) throw new SynthesisJobInvalidStateError("Keep at least one question to save.");
  const blank = rows.filter((sample) => sample.input === "").length;
  if (blank > 0) {
    throw new SynthesisJobInvalidStateError(blank === 1 ? "1 question is blank. Write it or remove it." : `${blank} questions are blank. Write them or remove them.`);
  }
  if (job.datasetName !== undefined && !job.datasetName.trim()) throw new SynthesisJobInvalidStateError("Name the dataset.");
  return rows;
}

/** True when the model couldn't read this case's image. */
function couldNotRead(sample: GoldenDatasetSample): boolean {
  const synthesis = sample.metadata?.synthesis;
  return typeof synthesis === "object" && synthesis !== null && (synthesis as { unread?: unknown }).unread === true;
}

function draftsOf(result: SynthesisResult) {
  return "draftSamples" in result ? result.draftSamples : [];
}

/** Image pre-fill runs on the image model; every other mode on the text model. */
function synthesisUseCase(mode: SynthesisMode): "imageSynthesis" | "goldenSynthesis" {
  return mode === "from_images" ? "imageSynthesis" : "goldenSynthesis";
}

/** Images can't be scanned for personal data, so an org that requires a clean scan can't send them to a model. */
export const IMAGES_NEED_SCAN_MESSAGE =
  "Your organization requires a clean personal-data scan before anything goes to a model, and images can't be scanned. An org admin can change this in Settings → Governance.";

/** What went wrong with a save, when the person can act on it. */
function saveFailureMessage(err: unknown): string {
  const readable =
    err instanceof InsufficientCreditsError ||
    err instanceof DatasetLimitError ||
    err instanceof DatasetNameConflictError ||
    err instanceof DatasetStorageLimitError ||
    err instanceof DatasetFormatError ||
    err instanceof DatasetNotFoundError ||
    err instanceof SynthesisJobInvalidStateError;
  return readable ? (err as Error).message : "The records couldn't be saved. Try again.";
}

/** Shown in place of the runner's `model_required` failure when no synthesis model is set. */
export const MODEL_REQUIRED_MESSAGE =
  "No model is available for drafting and generating datasets. An org admin can choose one in Settings → AI defaults; if none can be chosen, a platform admin needs to add a provider connection.";

/** The description a criteria draft starts from, or why it can't be drafted. */
function criteriaDescriptionOf(input: CreateSynthesisJobInput): string {
  const description = input.criteriaDescription?.trim() ?? "";
  if (description.length < 10) {
    throw new SynthesisJobInvalidStateError("Describe what a good answer does in a sentence or two");
  }
  if (description.length > CRITERIA_DESCRIPTION_MAX) {
    throw new SynthesisJobInvalidStateError(`Keep the description under ${CRITERIA_DESCRIPTION_MAX} characters`);
  }
  return description;
}

/** The example prompt, context and count a case draft starts from, or why it can't be drafted. */
function caseDraftOf(input: CreateSynthesisJobInput): { casePrompt: string; caseContext?: string; caseCount: number; caseExisting?: string[] } {
  const casePrompt = input.casePrompt?.trim() ?? "";
  if (!casePrompt) throw new SynthesisJobInvalidStateError("A prompt is needed to draft cases");
  if (casePrompt.length > CASE_PROMPT_MAX) {
    throw new SynthesisJobInvalidStateError(`Keep the prompt under ${CASE_PROMPT_MAX} characters`);
  }
  const caseContext = input.caseContext?.trim() || undefined;
  if (caseContext && caseContext.length > CASE_CONTEXT_MAX) {
    throw new SynthesisJobInvalidStateError(`Keep the context under ${CASE_CONTEXT_MAX} characters`);
  }
  const requested = Number.isInteger(input.caseCount) ? (input.caseCount as number) : 3;
  const caseExisting = (input.caseExisting ?? [])
    .map((text) => text.trim().slice(0, CASE_EXISTING_CHARS))
    .filter((text) => text && text !== casePrompt.slice(0, CASE_EXISTING_CHARS))
    .slice(0, CASE_EXISTING_MAX);
  return {
    casePrompt,
    ...(caseContext ? { caseContext } : {}),
    caseCount: Math.min(Math.max(requested, 1), CASE_DRAFT_MAX),
    ...(caseExisting.length > 0 ? { caseExisting } : {}),
  };
}
