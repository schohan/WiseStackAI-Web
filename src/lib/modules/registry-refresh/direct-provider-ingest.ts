import { type Db, ObjectId } from "mongodb";
import { ModelRegistryRepository } from "../model-registry/model-registry.repository";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../model-registry/model-registry.schema";
import type { ProviderConnectionDocument } from "../provider-connections/provider-connection.schema";
import { recordRegistryRefreshOutcome } from "./registry-refresh-outcome.repository";
import { skipModelUpdateReason } from "./openrouter-ingest";
import type { RegistryRefreshStats } from "./registry-refresh.schema";

export interface ListedProviderModel {
  id: string;
  displayName: string;
}

const DEFAULT_COMPLIANCE = {
  hipaa: false,
  gdpr: false,
  soc2: false,
  dataResidency: [] as string[],
};

export function stagedExternalId(catalogSlug: string, modelId: string): string {
  if (modelId.startsWith(`${catalogSlug}/`)) return modelId;
  return `${catalogSlug}/${modelId}`;
}

export function stagedIdentifier(catalogSlug: string, modelId: string): string {
  const prefix = `${catalogSlug}/`;
  return modelId.startsWith(prefix) ? modelId.slice(prefix.length) : modelId;
}

export function modelsListUrl(connection: ProviderConnectionDocument): string {
  const explicit = connection.modelsUrl?.trim();
  if (explicit) return explicit;
  const base = connection.apiBaseUrl?.trim().replace(/\/$/, "");
  if (!base) {
    throw new Error(`Provider "${connection.slug}" has no models URL`);
  }
  return `${base}/models`;
}

export function parseOpenAiCompatibleModelList(payload: unknown): ListedProviderModel[] {
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) {
    throw new Error("Models API returned an unexpected payload");
  }
  const models: ListedProviderModel[] = [];
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const id = (row as { id?: unknown }).id;
    if (typeof id !== "string" || !id.trim()) continue;
    const display = (row as { name?: unknown; display_name?: unknown }).name
      ?? (row as { display_name?: unknown }).display_name;
    models.push({
      id: id.trim(),
      displayName: typeof display === "string" && display.trim() ? display.trim() : id.trim(),
    });
  }
  return models;
}

export function parseAnthropicModelList(payload: unknown): ListedProviderModel[] {
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) {
    throw new Error("Anthropic models API returned an unexpected payload");
  }
  const models: ListedProviderModel[] = [];
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const id = (row as { id?: unknown }).id;
    if (typeof id !== "string" || !id.trim()) continue;
    const display = (row as { display_name?: unknown }).display_name;
    models.push({
      id: id.trim(),
      displayName: typeof display === "string" && display.trim() ? display.trim() : id.trim(),
    });
  }
  return models;
}

export async function fetchDirectProviderModels(
  connection: ProviderConnectionDocument,
  apiKey: string,
  signal?: AbortSignal,
): Promise<ListedProviderModel[]> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (connection.adapter === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else {
    headers.authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch(modelsListUrl(connection), { headers, signal });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `${connection.name} models API failed (${res.status}): ${body.slice(0, 200)}`,
    );
  }
  const payload = (await res.json()) as unknown;
  return connection.adapter === "anthropic"
    ? parseAnthropicModelList(payload)
    : parseOpenAiCompatibleModelList(payload);
}

async function ensureCatalogProvider(
  db: Db,
  connection: ProviderConnectionDocument,
  stats: RegistryRefreshStats,
): Promise<ProviderDocument> {
  const slug = connection.catalogProviderSlug?.trim();
  if (!slug) {
    throw new Error(`Provider "${connection.slug}" needs a catalog provider slug`);
  }
  const catalogRepo = new ModelRegistryRepository(db);
  const existing = await catalogRepo.findProviderBySlug(slug);
  const now = new Date();
  if (existing) {
    stats.providersUpdated += 1;
    await db.collection(PROVIDERS_COLLECTION).updateOne(
      { _id: existing._id },
      {
        $set: {
          updatedAt: now,
          "sourceKeys.direct": slug,
          ...(connection.apiBaseUrl ? { apiBaseUrl: connection.apiBaseUrl } : {}),
        },
      },
    );
    return existing;
  }

  const doc: Omit<ProviderDocument, "_id"> = {
    name: connection.name,
    slug,
    website: connection.website ?? null,
    apiBaseUrl: connection.apiBaseUrl ?? undefined,
    authMethod: connection.adapter === "anthropic" ? "x-api-key" : "bearer",
    regions: [],
    dataProcessingLocations: [],
    complianceCertifications: [],
    termsUrl: connection.termsUrl ?? null,
    sourceKeys: { direct: slug },
    crawlStatus: "approved",
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  const result = await db.collection(PROVIDERS_COLLECTION).insertOne(doc);
  stats.providersCreated += 1;
  return { _id: result.insertedId, ...doc };
}

export async function ingestDirectProviderModels(
  db: Db,
  connection: ProviderConnectionDocument,
  apiKey: string | undefined,
  stats: RegistryRefreshStats,
  signal: AbortSignal,
  jobId: ObjectId,
): Promise<void> {
  if (!apiKey) {
    throw new Error(`API key is not configured for provider "${connection.slug}"`);
  }
  if (signal.aborted) return;

  const provider = await ensureCatalogProvider(db, connection, stats);
  const catalogSlug = provider.slug;
  const listed = await fetchDirectProviderModels(connection, apiKey, signal);
  stats.totalFetched += listed.length;

  const col = db.collection<ModelDocument>(STAGED_MODELS_COLLECTION);
  let processed = 0;
  for (const model of listed) {
    if (signal.aborted) return;
    const externalId = stagedExternalId(catalogSlug, model.id);
    const identifier = stagedIdentifier(catalogSlug, model.id);
    const now = new Date();
    try {
      const existing = await col.findOne({ providerId: provider._id, identifier });
      if (!existing) {
        const inserted = await col.insertOne({
          providerId: provider._id,
          identifier,
          modelSlug: identifier,
          displayName: model.displayName,
          capabilities: ["chat"],
          contextWindow: 0,
          pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
          benchmarks: {},
          deploymentOptions: ["api"],
          compliance: DEFAULT_COMPLIANCE,
          status: "active",
          dataQuality: "partial",
          createdAt: now,
          updatedAt: now,
        } as ModelDocument);
        stats.modelsCreated += 1;
        await recordRegistryRefreshOutcome(db, {
          jobId,
          openRouterId: externalId,
          stagedModelId: inserted.insertedId,
          providerSlug: catalogSlug,
          outcome: "created",
          phase: "ingest",
          at: now,
        });
      } else {
        const skipReason = skipModelUpdateReason(existing);
        if (skipReason) {
          stats.modelsSkipped += 1;
          await recordRegistryRefreshOutcome(db, {
            jobId,
            openRouterId: externalId,
            stagedModelId: existing._id,
            providerSlug: catalogSlug,
            outcome: "skipped",
            phase: "ingest",
            message: skipReason,
            at: now,
          });
        } else {
          await col.updateOne(
            { _id: existing._id },
            {
              $set: {
                displayName: model.displayName,
                modelSlug: identifier,
                updatedAt: now,
              },
            },
          );
          stats.modelsUpdated += 1;
          await recordRegistryRefreshOutcome(db, {
            jobId,
            openRouterId: externalId,
            stagedModelId: existing._id,
            providerSlug: catalogSlug,
            outcome: "updated",
            phase: "ingest",
            at: now,
          });
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      stats.errors.push(`${externalId}: ${message}`);
    }
    processed += 1;
    if (processed === listed.length) {
      stats.totalFetched = listed.length;
    }
  }
}
