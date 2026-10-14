import { type Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "../model-registry/model-registry.repository";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../model-registry/model-registry.schema";
import { syncArtificialAnalysisToStagedModels } from "./artificial-analysis-ingest";
import { fetchOpenRouterModels } from "./openrouter-client";
import {
  fetchOpenRouterEndpoints,
  mapWithConcurrency,
} from "./openrouter-endpoints-client";
import {
  buildStagedModelUpsertFromOpenRouter,
  mapOpenRouterEndpoints,
  providerNameFromPrefix,
  skipModelUpdateReason,
  splitOpenRouterId,
} from "./openrouter-ingest";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import { recordRegistryRefreshOutcome } from "./registry-refresh-outcome.repository";
import type { RegistryRefreshOutcomeKind, RegistryRefreshPhase } from "./registry-refresh-outcome.schema";
import {
  emptyRegistryRefreshStats,
  type RegistryRefreshStats,
} from "./registry-refresh.schema";
import { ModelScoringService } from "../model-scoring/model-scoring.service";
import { scanWatchedChampions } from "../drift/drift-scanner";
import { ProviderConnectionRepository } from "../provider-connections/provider-connection.repository";
import {
  resolveRefreshApiKey,
  resolveStoredOrEnvApiKey,
} from "../provider-connections/resolve-credentials";
import { ingestDirectProviderModels } from "./direct-provider-ingest";

const activeAbortControllers = new Map<string, AbortController>();
const ENDPOINTS_CONCURRENCY = 10;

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

async function safeRecordOutcome(
  db: Db,
  stats: RegistryRefreshStats,
  input: {
    jobId: ObjectId;
    openRouterId: string;
    stagedModelId?: ObjectId;
    providerSlug?: string;
    outcome: RegistryRefreshOutcomeKind;
    phase: RegistryRefreshPhase;
    message?: string;
    at?: Date;
  },
): Promise<void> {
  try {
    await recordRegistryRefreshOutcome(db, input);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stats.errors.push(`audit ${input.openRouterId}: ${message}`);
  }
}

async function upsertStagedModel(
  db: Db,
  providerId: ObjectId,
  payload: ReturnType<typeof buildStagedModelUpsertFromOpenRouter>,
  stats: RegistryRefreshStats,
  audit: { jobId: ObjectId; openRouterId: string; providerSlug: string },
): Promise<void> {
  if (!payload) return;

  const col = db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);
  const existing = await col.findOne({
    providerId,
    identifier: payload.identifier,
  });

  const now = new Date();

  if (!existing) {
    const inserted = await col.insertOne({
      providerId,
      ...payload,
      createdAt: now,
      updatedAt: now,
    } as ModelDocument);
    stats.modelsCreated += 1;
    await safeRecordOutcome(db, stats, {
      jobId: audit.jobId,
      openRouterId: audit.openRouterId,
      stagedModelId: inserted.insertedId,
      providerSlug: audit.providerSlug,
      outcome: "created",
      phase: "ingest",
      at: now,
    });
    return;
  }

  const skipReason = skipModelUpdateReason(existing);
  if (skipReason) {
    stats.modelsSkipped += 1;
    await safeRecordOutcome(db, stats, {
      jobId: audit.jobId,
      openRouterId: audit.openRouterId,
      stagedModelId: existing._id,
      providerSlug: audit.providerSlug,
      outcome: "skipped",
      phase: "ingest",
      message: skipReason,
      at: now,
    });
    return;
  }

  await col.updateOne(
    { _id: existing._id },
    {
      $set: {
        displayName: payload.displayName,
        description: payload.description,
        modelSlug: payload.modelSlug,
        capabilities: payload.capabilities,
        contextWindow: payload.contextWindow,
        pricing: payload.pricing,
        benchmarks: payload.benchmarks,
        artificialAnalysis: payload.artificialAnalysis,
        openRouter: payload.openRouter,
        releasedAt: payload.releasedAt,
        deprecatedAt: payload.deprecatedAt,
        updatedAt: now,
      },
    },
  );
  stats.modelsUpdated += 1;
  await safeRecordOutcome(db, stats, {
    jobId: audit.jobId,
    openRouterId: audit.openRouterId,
    stagedModelId: existing._id,
    providerSlug: audit.providerSlug,
    outcome: "updated",
    phase: "ingest",
    at: now,
  });
}

async function fetchEndpointsForModels(
  db: Db,
  jobId: ObjectId,
  modelIds: string[],
  stats: RegistryRefreshStats,
  signal: AbortSignal,
  apiKey?: string | null,
): Promise<Map<string, ReturnType<typeof mapOpenRouterEndpoints>>> {
  const result = new Map<string, ReturnType<typeof mapOpenRouterEndpoints>>();

  await mapWithConcurrency(
    modelIds,
    ENDPOINTS_CONCURRENCY,
    async (modelId) => {
      throwIfAborted(signal);
      try {
        const raw = await fetchOpenRouterEndpoints(modelId, signal, apiKey);
        const mapped = mapOpenRouterEndpoints(raw);
        result.set(modelId, mapped);
        stats.endpointsFetched += 1;
      } catch (err) {
        stats.endpointsErrors += 1;
        const message = err instanceof Error ? err.message : String(err);
        stats.errors.push(`endpoints ${modelId}: ${message}`);
        const parts = splitOpenRouterId(modelId);
        await safeRecordOutcome(db, stats, {
          jobId,
          openRouterId: modelId,
          providerSlug: parts?.providerPrefix,
          outcome: "error",
          phase: "endpoints",
          message,
        });
      }
    },
    signal,
  );

  return result;
}

async function updateStagedModelEndpoints(
  db: Db,
  jobId: ObjectId,
  modelId: string,
  endpoints: ReturnType<typeof mapOpenRouterEndpoints>,
  stats: RegistryRefreshStats,
): Promise<void> {
  const col = db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);
  const parts = splitOpenRouterId(modelId);
  if (!parts) return;

  const catalogRepo = new ModelRegistryRepository(db);
  const provider = await catalogRepo.findProviderByOpenRouterPrefix(parts.providerPrefix);
  if (!provider) return;

  const existing = await col.findOne({
    providerId: provider._id,
    identifier: parts.modelTail,
  });
  if (!existing) return;

  const now = new Date();
  const skipReason = skipModelUpdateReason(existing);
  if (skipReason) {
    await safeRecordOutcome(db, stats, {
      jobId,
      openRouterId: modelId,
      stagedModelId: existing._id,
      providerSlug: parts.providerPrefix,
      outcome: "skipped",
      phase: "endpoints",
      message: skipReason,
      at: now,
    });
    return;
  }

  await col.updateOne(
    { _id: existing._id },
    {
      $set: {
        "openRouter.endpoints": endpoints,
        "openRouter.endpointsFetchedAt": now,
        updatedAt: now,
      },
    },
  );
  await safeRecordOutcome(db, stats, {
    jobId,
    openRouterId: modelId,
    stagedModelId: existing._id,
    providerSlug: parts.providerPrefix,
    outcome: "updated",
    phase: "endpoints",
    message: "Endpoints refreshed",
    at: now,
  });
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
  const sources = job.sources?.length ? job.sources : (["openrouter"] as const);
  const connection = job.providerConnectionId
    ? await new ProviderConnectionRepository(db).findById(job.providerConnectionId)
    : null;
  if (job.providerConnectionId && !connection) {
    await jobRepo.markFailed(jobId, "Provider connection not found", stats);
    activeAbortControllers.delete(jobId.toString());
    return;
  }

  try {
    const directAdapter =
      connection?.adapter === "openai-compatible" || connection?.adapter === "anthropic";

    if (directAdapter && connection) {
      await jobRepo.markRunning(jobId, "fetching_provider_models");
      await ingestDirectProviderModels(
        db,
        connection,
        resolveRefreshApiKey(connection),
        stats,
        abort.signal,
        jobId,
      );
    }

    if (!directAdapter && sources.includes("openrouter")) {
      await jobRepo.markRunning(jobId, "fetching_openrouter_models");
      const openRouterKey = connection
        ? resolveRefreshApiKey(connection)
        : await resolveStoredOrEnvApiKey(db, "openrouter");

      const models = await fetchOpenRouterModels(abort.signal, openRouterKey);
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
            if (!payload) {
              const message = "invalid OpenRouter model";
              stats.errors.push(`${model.id}: ${message}`);
              await safeRecordOutcome(db, stats, {
                jobId,
                openRouterId: model.id,
                providerSlug: prefix,
                outcome: "error",
                phase: "ingest",
                message,
              });
            } else {
              await upsertStagedModel(db, provider._id, payload, stats, {
                jobId,
                openRouterId: model.id,
                providerSlug: prefix,
              });
            }
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            stats.errors.push(`${model.id}: ${message}`);
            await safeRecordOutcome(db, stats, {
              jobId,
              openRouterId: model.id,
              providerSlug: prefix,
              outcome: "error",
              phase: "ingest",
              message,
            });
          }

          processed += 1;
          if (processed % 25 === 0 || processed === models.length) {
            const progress = 0.05 + (processed / Math.max(models.length, 1)) * 0.45;
            await jobRepo.updateProgress(
              jobId,
              progress,
              `ingesting_models (${processed}/${models.length})`,
              stats,
            );
          }
        }
      }

      await jobRepo.updateProgress(jobId, 0.5, "fetching_openrouter_endpoints", stats);

      const modelIds = models.map((m) => m.id);
      const endpointsByModel = await fetchEndpointsForModels(
        db,
        jobId,
        modelIds,
        stats,
        abort.signal,
        openRouterKey,
      );

      let endpointsProcessed = 0;
      for (const [modelId, endpoints] of endpointsByModel) {
        throwIfAborted(abort.signal);
        await updateStagedModelEndpoints(db, jobId, modelId, endpoints, stats);
        endpointsProcessed += 1;
        if (endpointsProcessed % 25 === 0 || endpointsProcessed === endpointsByModel.size) {
          const progress =
            0.5 + (endpointsProcessed / Math.max(endpointsByModel.size, 1)) * 0.35;
          await jobRepo.updateProgress(
            jobId,
            progress,
            `endpoints (${endpointsProcessed}/${endpointsByModel.size})`,
            stats,
          );
        }
      }
    }

    if (!directAdapter && sources.includes("artificial-analysis")) {
      await jobRepo.updateProgress(jobId, 0.88, "syncing_artificial_analysis", stats);
      const artificialAnalysisKey = connection
        ? resolveRefreshApiKey(connection)
        : await resolveStoredOrEnvApiKey(db, "artificial-analysis");
      const aaStats = await syncArtificialAnalysisToStagedModels(
        db,
        abort.signal,
        { jobId },
        artificialAnalysisKey,
      );
      stats.artificialAnalysisMatched += aaStats.matched;
      stats.errors.push(...aaStats.errors);
    }

    throwIfAborted(abort.signal);
    await jobRepo.updateProgress(jobId, 0.96, "recomputing_model_scores", stats);
    try {
      await new ModelScoringService(db).recomputeAll();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      stats.errors.push(`scoring recompute: ${message}`);
    }

    await jobRepo.markCompleted(jobId, stats);
    if (connection) {
      await new ProviderConnectionRepository(db).markRefreshed(connection._id, jobId, new Date());
    }
    // Registry refreshes are the source of truth for drift. Scanning reads only
    // registry metadata and never deducts recurring evaluation credits.
    try {
      await scanWatchedChampions(db, { trigger: "registry_refresh" });
    } catch (err) {
      console.error("[registry-refresh] drift scan failed:", err);
    }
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
