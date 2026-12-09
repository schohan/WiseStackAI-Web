import { safeFileName } from "../../../../modules/file-storage/safe-file-name";
import { describePiiTotals, scanTexts, type PiiType } from "../../../golden-datasets/workflows/datasets/pii-scan";
import { getPiiPolicy } from "../../../golden-datasets/workflows/datasets/pii-policy";
import { randomUUID } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { features } from "../../../../config";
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
import {
  resolveInferenceCredentials,
  toInferenceCredentialWire,
} from "../../../model-ingestion/workflows/source-management/resolve-credentials";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import { SynthesisBackendClient } from "../../../../modules/synthesis-backend-client/synthesis-backend.client";
import { workflowErrorFields, workflowLog } from "../../../../shared/workflow-log";
import { SynthesisBackendError } from "../../../../modules/synthesis-backend-client/synthesis-backend.schema";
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
  private backend: SynthesisBackendClient;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.jobRepo = new GoldenSynthesisJobRepository(db, orgId);
    this.docRepo = new DatasetSourceDocumentRepository(db, orgId);
    this.backend = new SynthesisBackendClient();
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

    const resolved = await resolvePlatformModel(this.db, synthesisUseCase(input.mode), this.orgId);
    const modelSnapshot: RunModelSnapshot = {
      requestedInferenceId: resolved.inferenceId,
      displayName: resolved.displayName,
      providerSlug: resolved.providerSlug,
      runner: "live",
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

    const executionJobId = job._id.toString();
    const payload = await this.buildBackendPayload(job, documentIds);
    const log = workflowLog("synthesis", {
      step: "service.createJob",
      orgId: this.orgId.toString(),
      userId: ctx.actorId.toString(),
      jobId: executionJobId,
    });
    log.info(
      { mode: job.mode, creditsEstimated, documentCount: documentIds.length },
      "submitting synthesis job",
    );
    let submitted;
    try {
      submitted = await this.backend.submitJob(payload);
    } catch (err) {
      log.error(workflowErrorFields(err), "synthesis submit failed");
      throw err;
    }
    log.info({ scenario: submitted.scenario }, "synthesis job submitted");
    const runner = submitted.scenario === "mock" || submitted.scenario === "live"
      ? submitted.scenario
      : modelSnapshot.runner;
    job.model = { ...modelSnapshot, runner };

    await this.jobRepo.update(job._id, { executionJobId, model: job.model });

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

  async syncJob(jobId: ObjectId): Promise<GoldenSynthesisJobDocument> {
    const job = await this.jobRepo.findById(jobId);
    if (!job) throw new SynthesisJobNotFoundError(jobId.toString());

    if (
      job.status === "ready_for_review" ||
      job.status === "failed" ||
      job.status === "cancelled" ||
      job.status === "committed"
    ) {
      return job;
    }

    const executionJobId = job.executionJobId ?? job._id.toString();
    let status;
    try {
      status = await this.backend.getStatus(executionJobId);
    } catch (err) {
      if (
        err instanceof SynthesisBackendError &&
        err.statusCode === 404 &&
        err.code === "not_found"
      ) {
        await this.markJobFailed(jobId, "Synthesis job not found on execution plane");
        return (await this.jobRepo.findById(jobId)) ?? job;
      }
      throw err;
    }

    if (status.status === "ready_for_review") {
      const results = await this.backend.getResults(executionJobId);
      if (job.mode === "draft_criteria") {
        const draftCriteria = criteriaList(results.draft_criteria ?? []).slice(0, DATASET_CRITERIA_MAX);
        if (draftCriteria.length === 0) {
          await this.markJobFailed(jobId, "The model did not draft any criteria. Try describing a good answer in more detail.");
        } else {
          await this.jobRepo.setStatus(jobId, "ready_for_review", { draftCriteria, progress: 1, creditsCharged: 0 });
        }
        return (await this.jobRepo.findById(jobId))!;
      }
      const metadata = synthesisMetadataFor(jobId.toString(), job.provider, job.model);
      if (job.mode === "draft_cases") {
        const draftSamples = results.draft_samples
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
      const draftSamples = results.draft_samples.map((draft, index) => {
        const id = `${jobId}:${index + 1}`;
        const file = files && draft.document_id ? files.get(draft.document_id) : undefined;
        return file ? imageDraftSample(draft, id, file, metadata) : mapSynthesisDraft(draft, id, metadata);
      });

      const creditsCharged =
        draftSamples.length * CREDIT_COSTS.goldenSynthesisPerGolden +
        (job.documentIds?.length ?? 0) * CREDIT_COSTS.goldenSynthesisPerDocument;

      await this.jobRepo.setStatus(jobId, "ready_for_review", {
        draftSamples,
        progress: 1,
        creditsCharged,
      });

      return (await this.jobRepo.findById(jobId))!;
    }

    if (status.status === "failed" || status.status === "cancelled") {
      if (status.status === "failed") {
        await this.markJobFailed(jobId, status.error_message, status.progress ?? job.progress);
      } else {
        await this.jobRepo.setStatus(jobId, status.status, {
          progress: status.progress ?? job.progress,
          errorMessage: status.error_message,
        });
      }
      return (await this.jobRepo.findById(jobId))!;
    }

    await this.jobRepo.update(jobId, {
      status: status.status,
      progress: status.progress ?? job.progress,
      errorMessage: status.error_message,
    });

    return (await this.jobRepo.findById(jobId))!;
  }

  async commitJob(
    jobId: ObjectId,
    samples: GoldenDatasetSample[],
    ctx: SynthesisContext,
  ) {
    const job = await this.syncJob(jobId);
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

    const executionJobId = job.executionJobId ?? job._id.toString();
    await this.backend.cancelJob(executionJobId);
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
    const job = await this.syncJob(jobId);
    return {
      ...job,
      draftSamples: job.draftSamples.map((draft, index) =>
        normalizeSynthesisDraft(draft, `${jobId}:${index + 1}`),
      ),
    };
  }

  private async buildBackendPayload(
    job: GoldenSynthesisJobDocument,
    documentIds: ObjectId[],
  ) {
    const storage = getFileStorageProvider();
    const documents = await this.docRepo.findByIds(documentIds);

    const fromFiles = job.mode === "from_documents" || job.mode === "from_images";
    if (fromFiles && documents.length !== documentIds.length) {
      throw new SourceDocumentNotFoundError("one or more documents");
    }

    const docPayload = await Promise.all(
      documents.map(async (doc) => ({
        document_id: doc._id.toString(),
        original_name: doc.originalName,
        mime_type: doc.mimeType,
        download_url: await storage.getSignedUrl({
          storageProvider: doc.storageProvider,
          storageKey: doc.storageKey,
          mimeType: doc.mimeType,
          originalName: doc.originalName,
          sizeBytes: doc.sizeBytes,
        }),
      })),
    );

    const inferenceId = (
      job.model
        ? job.model.requestedInferenceId
        : (await resolvePlatformModel(this.db, synthesisUseCase(job.mode), this.orgId)).inferenceId
    )?.trim();
    let model: {
      inference_id: string;
      display_name?: string;
      provider_slug?: string;
      api_base_url?: string;
      api_key?: string;
      adapter?: string;
    } | undefined;
    if (inferenceId) {
      const slash = inferenceId.indexOf("/");
      const slug = slash > 0 ? inferenceId.slice(0, slash) : inferenceId;
      const wire = toInferenceCredentialWire(
        await resolveInferenceCredentials(this.db, slug),
      );
      model = {
        inference_id: inferenceId,
        provider_slug: job.model?.providerSlug || slug,
        ...(job.model?.displayName ? { display_name: job.model.displayName } : {}),
        ...wire,
      };
    }

    return {
      job_id: job._id.toString(),
      organization_id: this.orgId.toString(),
      mode: job.mode,
      provider: job.provider,
      ...(job.mode === "from_contexts" ? { contexts: job.contexts } : {}),
      ...(fromFiles ? { documents: docPayload } : {}),
      ...(model ? { model } : {}),
      options: {
        max_goldens_per_context: job.options.maxGoldensPerContext,
        include_expected_output: job.options.includeExpectedOutput,
        source_files: documents.map((d) => d.originalName),
        context_chunks: job.options.contextChunks,
        unanswerable_share: job.options.unanswerableShare,
        multi_hop_share: job.options.multiHopShare,
        ...(job.mode === "from_images"
          ? { field_schema: job.fieldSchema ?? [], extraction_prompt: job.extractionPrompt }
          : {}),
        ...(job.mode === "draft_criteria"
          ? { criteria_description: job.criteriaDescription, ...(job.taskLabel ? { task_label: job.taskLabel } : {}) }
          : {}),
        ...(job.mode === "draft_cases"
          ? {
              case_prompt: job.casePrompt,
              ...(job.caseContext ? { case_context: job.caseContext } : {}),
              ...(job.caseCount ? { case_count: job.caseCount } : {}),
              ...(job.taskLabel ? { task_label: job.taskLabel } : {}),
            }
          : {}),
      },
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

/** Image pre-fill runs on the image model; every other mode on the text model. */
function synthesisUseCase(mode: SynthesisMode): "imageSynthesis" | "goldenSynthesis" {
  return mode === "from_images" ? "imageSynthesis" : "goldenSynthesis";
}

/** Shown in place of the execution plane's `model_required` code when no synthesis model is set. */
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
