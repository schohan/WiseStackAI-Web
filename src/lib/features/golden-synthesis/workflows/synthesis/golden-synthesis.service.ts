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
import { InsufficientCreditsError } from "../../../billing/workflows/accounts/billing.schema";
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
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { workflowErrorFields, workflowLog } from "../../../../shared/workflow-log";
import { GOLDEN_SYNTHESIS_JOB, goldenSynthesisActiveKey, type GoldenSynthesisJobPayload } from "./synthesis-job.schema";
import type { SourceDocument, SynthesisResult } from "./synthesis-runner";
import { DatasetSourceDocumentRepository } from "./dataset-source-document.repository";
import { mapSynthesisDraft, normalizeSynthesisDraft, synthesisMetadataFor } from "./synthesis-draft";
import { GoldenSynthesisJobRepository } from "./golden-synthesis-job.repository";
import { CaseFileService, isImageMimeType } from "../../../golden-datasets/workflows/case-files/case-files";
import { criteriaList, datasetTaskTypeLabel, DATASET_CRITERIA_MAX, type DatasetField } from "../../../../dataset-task-types";
import { IMAGE_PREFILL_MAX, extractionPromptFor, imageDraftSample } from "./image-prefill";
import {
  isAllowedDocumentUpload,
  CASE_CONTEXT_MAX,
  CASE_DRAFT_MAX,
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
          ? [caseDraft.casePrompt, caseDraft.caseContext ?? ""].filter(Boolean)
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
      await assertGenerationAffordable(this.db, this.orgId, creditsEstimated);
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
      jobId: job._id.toString(),
    });
    let queued;
    try {
      queued = await this.queue.enqueue<GoldenSynthesisJobPayload>({
        type: GOLDEN_SYNTHESIS_JOB,
        payload: { organizationId: this.orgId.toString(), synthesisJobId: job._id.toString(), mock },
        activeKey: goldenSynthesisActiveKey(job._id.toString()),
        maxAttempts: 2,
      });
    } catch (err) {
      log.error(workflowErrorFields(err), "synthesis enqueue failed");
      await this.markJobFailed(job._id, "The job could not be started. Try again.");
      throw err;
    }
    log.info({ mode: job.mode, creditsEstimated, documentCount: documentIds.length, mock }, "synthesis job queued");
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
            errorMessage: "Your organization ran out of credits while drafting. Top up in Settings → Billing, or write the cases yourself.",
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

    const creditsCharged =
      draftSamples.length * CREDIT_COSTS.goldenSynthesisPerGolden +
      (job.documentIds?.length ?? 0) * CREDIT_COSTS.goldenSynthesisPerDocument;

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

  async commitJob(
    jobId: ObjectId,
    samples: GoldenDatasetSample[],
    ctx: SynthesisContext,
  ) {
    const job = await this.reconcileWithJob(jobId);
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

    if (samples.length === 0) {
      throw new SynthesisJobInvalidStateError("At least one sample is required to commit");
    }

    if (job.creditsCharged > 0) {
      const billing = new BillingService(this.db, this.orgId);
      await billing.deductCredits(
        job.creditsCharged,
        "golden_synthesis",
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
      await warnIfNearBudget(this.db, this.orgId);
    }

    const metadata = synthesisMetadataFor(
      jobId.toString(), job.provider, job.model, job.completedAt?.toISOString(),
    );
    const stamped: GoldenDatasetSample[] = samples.map((sample) => ({
      ...sample,
      metadata: { ...sample.metadata, synthesis: metadata },
    }));

    const datasetService = new GoldenDatasetService(this.db, this.orgId);
    const dataset = job.targetDatasetId
      ? await datasetService.appendSamples(job.targetDatasetId, stamped, ctx)
      : await datasetService.createDataset(
      {
        projectId: job.projectId?.toString() ?? "",
        name: job.datasetName ?? "Synthesized dataset",
        description: job.datasetDescription,
        format: "json",
      },
      stamped,
      ctx,
    );

    if (job.documentIds?.length) {
      await this.docRepo.linkToDataset(job.documentIds, dataset._id);
    }

    await this.jobRepo.setStatus(jobId, "committed", {
      resultDatasetId: dataset._id,
      draftSamples: stamped,
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.synthesis.committed",
        resourceType: "goldenSynthesisJob",
        resourceId: job._id,
        after: { datasetId: dataset._id.toString(), sampleCount: samples.length },
        headers: ctx.headers,
      }),
    );

    return dataset;
  }

  async cancelJob(jobId: ObjectId, ctx: SynthesisContext): Promise<void> {
    const job = await this.jobRepo.findById(jobId);
    if (!job) throw new SynthesisJobNotFoundError(jobId.toString());

    const queued = await this.queue.getActiveByKey(goldenSynthesisActiveKey(jobId.toString()));
    if (queued) await this.queue.requestCancel(queued._id);
    await this.jobRepo.setStatus(jobId, "cancelled", { progress: job.progress });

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

function draftsOf(result: SynthesisResult) {
  return "draftSamples" in result ? result.draftSamples : [];
}

/** Image pre-fill runs on the image model; every other mode on the text model. */
function synthesisUseCase(mode: SynthesisMode): "imageSynthesis" | "goldenSynthesis" {
  return mode === "from_images" ? "imageSynthesis" : "goldenSynthesis";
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
function caseDraftOf(input: CreateSynthesisJobInput): { casePrompt: string; caseContext?: string; caseCount: number } {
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
  return { casePrompt, ...(caseContext ? { caseContext } : {}), caseCount: Math.min(Math.max(requested, 1), CASE_DRAFT_MAX) };
}
