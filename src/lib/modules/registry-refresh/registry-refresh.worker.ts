import { type Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "../model-registry/model-registry.repository";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../model-registry/model-registry.schema";
import { fetchOpenRouterModels } from "./openrouter-client";
import {
  buildStagedModelUpsertFromOpenRouter,
  providerNameFromPrefix,
  shouldSkipModelUpdate,
  splitOpenRouterId,
} from "./openrouter-ingest";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import {
  emptyRegistryRefreshStats,
  type RegistryRefreshStats,
} from "./registry-refresh.schema";

const activeAbortControllers = new Map<string, AbortController>();

export function cancelRegistryRefreshInProcess(jobId: string): boolean {
  const controller = activeAbortControllers.get(jobId);
  if (!controller) return false;
  controller.abort();
  return true;
}

class JobCancelledError extends Error {
  constructor() {
    super("Job cancelled");
    this.name = "AbortError";
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new JobCancelledError();
}

async function ensureProviderForPrefix(
  db: Db,
  catalogRepo: ModelRegistryRepository,
  providerPrefix: string,
  stats: RegistryRefreshStats,
): Promise<ProviderDocument> {
  const existing = await catalogRepo.findProviderByOpenRouterPrefix(providerPrefix);
  if (existing) {
    stats.providersUpdated += 1;
    await db.collection(PROVIDERS_COLLECTION).updateOne(
      { _id: existing._id },
      {
        $set: {
          crawlStatus: "review_ready",
          updatedAt: new Date(),
          "sourceKeys.openrouter": providerPrefix,
        },
      },
    );
    return existing;
  }

  const now = new Date();
  const doc: Omit<ProviderDocument, "_id"> = {
    name: providerNameFromPrefix(providerPrefix),
    slug: providerPrefix,
    apiBaseUrl: "https://openrouter.ai/api/v1",
    authMethod: "bearer",
    regions: [],
    dataProcessingLocations: [],
    complianceCertifications: [],
    termsUrl: "https://openrouter.ai/terms",
    sourceKeys: { openrouter: providerPrefix },
    crawlStatus: "review_ready",
    status: "active",
    createdAt: now,
    updatedAt: now,
  };

  const result = await db.collection(PROVIDERS_COLLECTION).insertOne(doc);
  stats.providersCreated += 1;
  return { _id: result.insertedId, ...doc };
}

async function upsertStagedModel(
  db: Db,
  providerId: ObjectId,
  payload: ReturnType<typeof buildStagedModelUpsertFromOpenRouter>,
  stats: RegistryRefreshStats,
): Promise<void> {
  if (!payload) return;

  const col = db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);
  const existing = await col.findOne({
    providerId,
    identifier: payload.identifier,
  });

  const now = new Date();

  if (!existing) {
    await col.insertOne({
      providerId,
      ...payload,
      createdAt: now,
      updatedAt: now,
    } as ModelDocument);
    stats.modelsCreated += 1;
    return;
  }

  if (shouldSkipModelUpdate(existing)) {
    stats.modelsSkipped += 1;
    return;
  }

  await col.updateOne(
    { _id: existing._id },
    {
      $set: {
        displayName: payload.displayName,
        modelSlug: payload.modelSlug,
        capabilities: payload.capabilities,
        contextWindow: payload.contextWindow,
        pricing: payload.pricing,
        artificialAnalysis: payload.artificialAnalysis,
        updatedAt: now,
      },
    },
  );
  stats.modelsUpdated += 1;
}

export async function executeRegistryRefreshJob(
  db: Db,
  jobId: ObjectId,
): Promise<void> {
  const jobRepo = new RegistryRefreshJobRepository(db);
  const catalogRepo = new ModelRegistryRepository(db);
  const job = await jobRepo.findById(jobId);
  if (!job || !["queued", "running"].includes(job.status)) {
    return;
  }

  const abort = new AbortController();
  activeAbortControllers.set(jobId.toString(), abort);
  const stats = emptyRegistryRefreshStats();

  try {
    await jobRepo.markRunning(jobId, "fetching_openrouter_models");

    const models = await fetchOpenRouterModels(abort.signal);
    stats.totalFetched = models.length;

    const byProvider = new Map<string, typeof models>();
    for (const model of models) {
      const parts = splitOpenRouterId(model.id);
      if (!parts) continue;
      const list = byProvider.get(parts.providerPrefix) ?? [];
      list.push(model);
      byProvider.set(parts.providerPrefix, list);
    }

    const providerPrefixes = [...byProvider.keys()].sort();
    let processed = 0;

    for (const prefix of providerPrefixes) {
      throwIfAborted(abort.signal);

      const provider = await ensureProviderForPrefix(db, catalogRepo, prefix, stats);
      const providerModels = byProvider.get(prefix) ?? [];

      for (const model of providerModels) {
        throwIfAborted(abort.signal);

        try {
          const payload = buildStagedModelUpsertFromOpenRouter(model);
          await upsertStagedModel(db, provider._id, payload, stats);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          stats.errors.push(`${model.id}: ${message}`);
        }

        processed += 1;
        if (processed % 25 === 0 || processed === models.length) {
          const progress = 0.1 + (processed / Math.max(models.length, 1)) * 0.9;
          await jobRepo.updateProgress(
            jobId,
            progress,
            `ingesting_models (${processed}/${models.length})`,
            stats,
          );
        }
      }
    }

    await jobRepo.markCompleted(jobId, stats);
  } catch (err) {
    if (err instanceof JobCancelledError || (err instanceof Error && err.name === "AbortError")) {
      await jobRepo.markCancelled(jobId, stats);
      return;
    }

    const message = err instanceof Error ? err.message : "Registry refresh failed";
    stats.errors.push(message);
    await jobRepo.markFailed(jobId, message, stats);
  } finally {
    activeAbortControllers.delete(jobId.toString());
  }
}
