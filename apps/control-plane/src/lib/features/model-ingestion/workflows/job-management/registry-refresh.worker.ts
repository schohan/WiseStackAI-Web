import { type Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "../../../model-registry/workflows/catalog/model-registry.repository";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { INFERENCE_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/inference-model.schema";
import { syncArtificialAnalysisToStagedModels } from "./artificial-analysis-ingest";
import { fetchOpenRouterModels, openRouterApiRoot, verifyOpenRouterApiKey } from "./openrouter-client";
import {
  fetchOpenRouterEndpoints,
  mapWithConcurrency,
} from "./openrouter-endpoints-client";
import {
  buildStagedModelUpsertFromOpenRouter,
  filterOpenRouterCatalog,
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
import { ModelScoringService } from "../../../model-scoring/workflows/scoring/model-scoring.service";
import { autoFillExamples } from "../../../examples/example-showcase.service";
import { scanWatchedApprovedModels } from "../../../drift/workflows/watch/drift-scanner";
import { ProviderConnectionRepository } from "../source-management/provider-connection.repository";
import type { ProviderConnectionDocument } from "../source-management/provider-connection.schema";
import { resolveRefreshApiKey } from "../source-management/resolve-credentials";
import { ingestDirectProviderModels } from "./direct-provider-ingest";
import { sortRefreshConnections } from "./registry-refresh-targets";
import type { RegistryRefreshJobDocument } from "./registry-refresh.schema";
import {
  absorbableDirectOnlyRows,
  familyKeysForStagedModel,
  matchStagedByFamilyKeys,
  repointPromotedInference,
} from "./source-identity";
import { resolveInferenceId } from "../../../model-registry/workflows/catalog/staged-to-inference";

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

export async function upsertStagedModel(
  db: Db,
  provider: ProviderDocument,
  payload: ReturnType<typeof buildStagedModelUpsertFromOpenRouter>,
  stats: RegistryRefreshStats,
  audit: { jobId: ObjectId; openRouterId: string; providerSlug: string; connection?: ProviderConnectionDocument },
): Promise<void> {
  if (!payload) return;

  const col = db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);
  const existing = await col.findOne({
    providerId: provider._id,
    identifier: payload.identifier,
  });

  const now = new Date();
  const provenance = audit.connection
    ? { catalogImport: { sourceId: audit.connection._id, sourceName: audit.connection.name, runId: audit.jobId } }
    : {};

  if (!existing) {
    const providerRows = await col.find({ providerId: provider._id }).toArray();
    const familyMatch = matchStagedByFamilyKeys(
      familyKeysForStagedModel(payload),
      absorbableDirectOnlyRows(providerRows),
    );
    if (familyMatch.kind === "several") {
      stats.errors.push(
        `${audit.openRouterId}: ambiguous direct-only match; inserted OpenRouter row without absorbing`,
      );
    } else if (familyMatch.kind === "one") {
      const directRow = familyMatch.match;
      const directAlias = directRow.sourceAliases?.direct?.nativeId
        ? directRow.sourceAliases.direct
        : {
            connectionSlug: directRow.sourceAliases?.direct?.connectionSlug ?? "",
            nativeId: directRow.identifier,
            fetchedAt: now,
          };
      const oldInferenceId = resolveInferenceId(directRow, provider);
      await col.updateOne(
        { _id: directRow._id },
        {
          $set: {
            identifier: payload.identifier,
            displayName: payload.displayName,
            description: payload.description,
            modelSlug: payload.modelSlug,
            capabilities: payload.capabilities,
            contextWindow: payload.contextWindow,
            pricing: payload.pricing,
            leaderboardScores: payload.leaderboardScores,
            artificialAnalysis: payload.artificialAnalysis,
            openRouter: payload.openRouter,
            releasedAt: payload.releasedAt,
            deprecatedAt: payload.deprecatedAt,
            primarySource: "openrouter",
            ...provenance,
            sourceAliases: {
              ...directRow.sourceAliases,
              direct: directAlias,
            },
            updatedAt: now,
          },
        },
      );
      const repoint = await repointPromotedInference(db, oldInferenceId, audit.openRouterId, {
        modelSlug: payload.modelSlug,
        catalogIdentifier: payload.identifier,
        providerSlug: audit.providerSlug,
        stagedModelId: directRow._id.toString(),
      });
      if (repoint === "aliased-existing") {
        stats.errors.push(
          `${audit.openRouterId}: inference id ${oldInferenceId} already has a separate catalog row; alias recorded on the OpenRouter row`,
        );
      }
      stats.modelsUpdated += 1;
      await safeRecordOutcome(db, stats, {
        jobId: audit.jobId,
        openRouterId: audit.openRouterId,
        stagedModelId: directRow._id,
        providerSlug: audit.providerSlug,
        outcome: "updated",
        phase: "ingest",
        message: "Absorbed direct-only model",
        at: now,
      });
      return;
    }

    const inserted = await col.insertOne({
      providerId: provider._id,
      ...payload,
      primarySource: "openrouter",
      ...provenance,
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
        leaderboardScores: payload.leaderboardScores,
        artificialAnalysis: payload.artificialAnalysis,
        openRouter: {
          ...payload.openRouter,
          endpoints: existing?.openRouter?.endpoints,
          endpointsFetchedAt: existing?.openRouter?.endpointsFetchedAt,
        },
        releasedAt: payload.releasedAt,
        deprecatedAt: payload.deprecatedAt,
        primarySource: "openrouter",
        ...provenance,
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
  apiRoot?: string,
): Promise<Map<string, ReturnType<typeof mapOpenRouterEndpoints>>> {
  const result = new Map<string, ReturnType<typeof mapOpenRouterEndpoints>>();

  await mapWithConcurrency(
    modelIds,
    ENDPOINTS_CONCURRENCY,
    async (modelId) => {
      throwIfAborted(signal);
      try {
        const raw = await fetchOpenRouterEndpoints(modelId, signal, apiKey, apiRoot);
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

async function connectionsForJob(
  db: Db,
  job: RegistryRefreshJobDocument,
): Promise<ProviderConnectionDocument[]> {
  const repo = new ProviderConnectionRepository(db);
  const ids = job.providerConnectionIds?.length
    ? job.providerConnectionIds
    : job.providerConnectionId
      ? [job.providerConnectionId]
      : [];

  if (ids.length > 0) {
    const found: ProviderConnectionDocument[] = [];
    for (const id of ids) {
      const doc = await repo.findById(id);
      if (doc) found.push(doc);
    }
    return sortRefreshConnections(found);
  }

  const wanted = new Set(job.sources?.length ? job.sources : ["openrouter"]);
  const active = await repo.listActive();
  return sortRefreshConnections(active.filter((connection) => wanted.has(connection.adapter)));
}

function progressInSlice(base: number, span: number, local: number): number {
  return Math.min(0.94, base + local * span);
}

async function refreshOpenRouterConnection(
  db: Db,
  jobRepo: RegistryRefreshJobRepository,
  catalogRepo: ModelRegistryRepository,
  jobId: ObjectId,
  connection: ProviderConnectionDocument,
  stats: RegistryRefreshStats,
  signal: AbortSignal,
  progressBase: number,
  progressSpan: number,
): Promise<void> {
  const openRouterKey = resolveRefreshApiKey(connection);
  if (!openRouterKey) {
    throw new Error(
      `${connection.name} needs an API key stored on the provider source. OpenRouter refresh does not read OPENROUTER_API_KEY from the environment.`,
    );
  }

  const apiRoot = openRouterApiRoot({
    modelsUrl: connection.modelsUrl,
    apiBaseUrl: connection.apiBaseUrl,
  });
  await jobRepo.updateProgress(
    jobId,
    progressInSlice(progressBase, progressSpan, 0.02),
    `verifying_openrouter_key (${connection.name})`,
    stats,
  );
  await verifyOpenRouterApiKey(openRouterKey, apiRoot, signal);

  await jobRepo.updateProgress(
    jobId,
    progressInSlice(progressBase, progressSpan, 0.04),
    `fetching_openrouter_models (${connection.name})`,
    stats,
  );
  const models = filterOpenRouterCatalog(
    await fetchOpenRouterModels(signal, openRouterKey, apiRoot),
    connection.modelCreatorKeys,
  );
  stats.totalFetched += models.length;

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
        throwIfAborted(signal);

        const provider = await ensureProviderForPrefix(db, catalogRepo, prefix, stats);
        const providerModels = byProvider.get(prefix) ?? [];

        for (const model of providerModels) {
          throwIfAborted(signal);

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
              await upsertStagedModel(db, provider, payload, stats, {
                jobId,
                openRouterId: model.id,
                providerSlug: prefix,
                connection,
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
            const progress = progressInSlice(
              progressBase,
              progressSpan,
              0.05 + (processed / Math.max(models.length, 1)) * 0.5,
            );
            await jobRepo.updateProgress(
              jobId,
              progress,
              `${connection.name}: models (${processed}/${models.length})`,
              stats,
            );
          }
        }
      }

      await jobRepo.updateProgress(
        jobId,
        progressInSlice(progressBase, progressSpan, 0.58),
        `fetching_openrouter_endpoints (${connection.name})`,
        stats,
      );

      const modelIds = models.map((m) => m.id);
      const endpointsByModel = await fetchEndpointsForModels(
        db,
        jobId,
        modelIds,
        stats,
        signal,
        openRouterKey,
        apiRoot,
      );

      let endpointsProcessed = 0;
      for (const [modelId, endpoints] of endpointsByModel) {
        throwIfAborted(signal);
        await updateStagedModelEndpoints(db, jobId, modelId, endpoints, stats);
        endpointsProcessed += 1;
        if (endpointsProcessed % 25 === 0 || endpointsProcessed === endpointsByModel.size) {
          const progress = progressInSlice(
            progressBase,
            progressSpan,
            0.58 + (endpointsProcessed / Math.max(endpointsByModel.size, 1)) * 0.4,
          );
          await jobRepo.updateProgress(
            jobId,
            progress,
            `${connection.name}: endpoints (${endpointsProcessed}/${endpointsByModel.size})`,
            stats,
          );
        }
      }
}

async function refreshConnection(
  db: Db,
  jobRepo: RegistryRefreshJobRepository,
  catalogRepo: ModelRegistryRepository,
  jobId: ObjectId,
  connection: ProviderConnectionDocument,
  stats: RegistryRefreshStats,
  signal: AbortSignal,
  progressBase: number,
  progressSpan: number,
): Promise<void> {
  if (connection.adapter === "openai-compatible" || connection.adapter === "anthropic") {
    await jobRepo.updateProgress(
      jobId,
      progressInSlice(progressBase, progressSpan, 0.05),
      `fetching_provider_models (${connection.name})`,
      stats,
    );
    await ingestDirectProviderModels(
      db,
      connection,
      resolveRefreshApiKey(connection),
      stats,
      signal,
      jobId,
    );
    return;
  }

  if (connection.adapter === "openrouter") {
    await refreshOpenRouterConnection(
      db,
      jobRepo,
      catalogRepo,
      jobId,
      connection,
      stats,
      signal,
      progressBase,
      progressSpan,
    );
    return;
  }

  if (connection.adapter === "artificial-analysis") {
    await jobRepo.updateProgress(
      jobId,
      progressInSlice(progressBase, progressSpan, 0.2),
      `syncing_artificial_analysis (${connection.name})`,
      stats,
    );
    const aaStats = await syncArtificialAnalysisToStagedModels(
      db,
      signal,
      { jobId },
      resolveRefreshApiKey(connection),
      connection.modelsUrl,
    );
    stats.artificialAnalysisMatched += aaStats.matched;
    stats.errors.push(...aaStats.errors);
  }
}

const NON_PROVIDER_SLUG = /^(?:~|@preset$)/i;
const PRESET_MODEL_ID = /^@preset(\/|$)/i;

/** Drop providers and models that are not an explicit provider (`~` aliases and `@preset`). */
async function retireOpenRouterNonProviders(db: Db): Promise<void> {
  const now = new Date();
  const providers = db.collection<ProviderDocument>(PROVIDERS_COLLECTION);
  const aliasProviders = await providers
    .find(
      {
        $or: [
          { slug: { $regex: NON_PROVIDER_SLUG } },
          { name: { $regex: NON_PROVIDER_SLUG } },
          { "sourceKeys.openrouter": { $regex: NON_PROVIDER_SLUG } },
        ],
      },
      { projection: { _id: 1 } },
    )
    .toArray();

  if (aliasProviders.length > 0) {
    const providerIds = aliasProviders.map((provider) => provider._id);
    await providers.updateMany(
      { _id: { $in: providerIds } },
      { $set: { status: "inactive", updatedAt: now } },
    );
    await db.collection(STAGED_MODELS_COLLECTION).updateMany(
      { providerId: { $in: providerIds }, status: { $ne: "inactive" } },
      { $set: { status: "inactive", updatedAt: now } },
    );
  }

  await db.collection(INFERENCE_MODELS_COLLECTION).updateMany(
    {
      status: { $ne: "inactive" },
      $or: [
        { id: { $regex: /^~/ } },
        { slug: { $regex: /^~/ } },
        { providerSlug: { $regex: /^~/ } },
        { canonical_slug: { $regex: /^~/ } },
        { canonicalSlug: { $regex: /^~/ } },
        { id: { $regex: PRESET_MODEL_ID } },
        { slug: { $regex: PRESET_MODEL_ID } },
        { providerSlug: { $regex: /^@preset$/i } },
        { canonical_slug: { $regex: PRESET_MODEL_ID } },
        { canonicalSlug: { $regex: PRESET_MODEL_ID } },
      ],
    },
    { $set: { status: "inactive", updatedAt: now } },
  );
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
  const connectionRepo = new ProviderConnectionRepository(db);

  try {
    const targets = await connectionsForJob(db, job);
    await retireOpenRouterNonProviders(db);
    if (targets.length === 0) {
      await jobRepo.markFailed(jobId, "No provider sources to refresh", stats);
      return;
    }

    await jobRepo.markRunning(jobId, `refreshing ${targets[0]?.name ?? "sources"}`);
    const span = 0.9 / targets.length;
    const refreshed: ObjectId[] = [];
    const failures: string[] = [];
    const failedConnectionIds: ObjectId[] = [];

    for (let index = 0; index < targets.length; index += 1) {
      throwIfAborted(abort.signal);
      const connection = targets[index];
      if (!connection) continue;
      try {
        await refreshConnection(
          db,
          jobRepo,
          catalogRepo,
          jobId,
          connection,
          stats,
          abort.signal,
          index * span,
          span,
        );
        refreshed.push(connection._id);
      } catch (err) {
        if (err instanceof JobCancelledError || (err instanceof Error && err.name === "AbortError")) {
          throw err;
        }
        const message = err instanceof Error ? err.message : String(err);
        failures.push(`${connection.name}: ${message}`);
        failedConnectionIds.push(connection._id);
        stats.errors.push(`${connection.name}: ${message}`);
      }
    }

    if (failures.length === targets.length) {
      await jobRepo.markFailed(jobId, failures[0] ?? "Registry refresh failed", stats);
      return;
    }

    throwIfAborted(abort.signal);
    await jobRepo.updateProgress(jobId, 0.96, "recomputing_model_scores", stats);
    try {
      await new ModelScoringService(db).recomputeAll();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      stats.errors.push(`scoring recompute: ${message}`);
    }

    await jobRepo.markCompleted(jobId, stats, failedConnectionIds);
    const refreshedAt = new Date();
    for (const connectionId of refreshed) {
      await connectionRepo.markRefreshed(connectionId, jobId, refreshedAt);
    }
    // Registry refreshes are the source of truth for drift. Scanning reads only
    // registry metadata and never deducts recurring benchmark credits.
    try {
      await scanWatchedApprovedModels(db, { trigger: "registry_refresh" });
    } catch (err) {
      console.error("[registry-refresh] drift scan failed:", err);
    }
    // Examples need scored models, which exist from here on. Fill any that are missing.
    try {
      await autoFillExamples(db);
    } catch (err) {
      console.error("[registry-refresh] example fill failed:", err);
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
