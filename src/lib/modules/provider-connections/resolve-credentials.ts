import type { Db, ObjectId } from "mongodb";
import { artificialAnalysis, openRouter } from "../../config";
import { PROVIDERS_COLLECTION } from "../model-registry/model-registry.schema";
import { decryptOptional } from "./credentials-crypto";
import { ProviderConnectionRepository } from "./provider-connection.repository";
import type {
  ProviderConnectionAdapter,
  ProviderConnectionDocument,
} from "./provider-connection.schema";

export interface ResolvedInferenceCredentials {
  connectionId?: string;
  adapter: ProviderConnectionAdapter;
  apiKey?: string;
  secretKey?: string;
  apiBaseUrl?: string;
  source: "database" | "environment";
}

export interface InferenceCredentialWire {
  api_base_url?: string;
  api_key?: string;
  adapter?: ProviderConnectionAdapter;
}

export function defaultOpenRouterBaseUrl(): string {
  return openRouter.modelsUrl.replace(/\/models\/?$/, "");
}

export function connectionApiKey(doc: ProviderConnectionDocument): string | undefined {
  return decryptOptional(doc.credentials?.apiKey) ?? decryptOptional(doc.credentials?.secretKey);
}

export function connectionSecretKey(doc: ProviderConnectionDocument): string | undefined {
  return decryptOptional(doc.credentials?.secretKey);
}

function fromConnection(
  doc: ProviderConnectionDocument,
  apiKey: string | undefined,
): ResolvedInferenceCredentials {
  return {
    connectionId: doc._id.toString(),
    adapter: doc.adapter,
    apiKey,
    secretKey: connectionSecretKey(doc),
    apiBaseUrl: doc.apiBaseUrl?.trim() || undefined,
    source: "database",
  };
}

/**
 * Resolve the key and base URL for a catalog provider slug.
 * Direct connection wins, then the active OpenRouter connection, then env.
 */
export async function resolveInferenceCredentials(
  db: Db,
  catalogProviderSlug: string,
): Promise<ResolvedInferenceCredentials | null> {
  const repo = new ProviderConnectionRepository(db);
  const direct = await repo.findActiveDirectByCatalogSlug(catalogProviderSlug);
  if (direct) {
    return fromConnection(direct, connectionApiKey(direct));
  }

  const aggregate = await repo.findActiveByAdapter("openrouter");
  if (aggregate) {
    const stored = connectionApiKey(aggregate);
    if (stored) {
      return {
        ...fromConnection(aggregate, stored),
        apiBaseUrl: aggregate.apiBaseUrl?.trim() || defaultOpenRouterBaseUrl(),
      };
    }
  }

  if (openRouter.apiKey) {
    return {
      adapter: "openrouter",
      apiKey: openRouter.apiKey,
      apiBaseUrl: aggregate?.apiBaseUrl?.trim() || defaultOpenRouterBaseUrl(),
      source: "environment",
      ...(aggregate ? { connectionId: aggregate._id.toString() } : {}),
    };
  }

  return null;
}

export function toInferenceCredentialWire(
  resolved: ResolvedInferenceCredentials | null,
): InferenceCredentialWire {
  if (!resolved) return {};
  return {
    ...(resolved.apiBaseUrl ? { api_base_url: resolved.apiBaseUrl } : {}),
    ...(resolved.apiKey ? { api_key: resolved.apiKey } : {}),
    adapter: resolved.adapter,
  };
}

/** Key used while refreshing one connection. Database wins; env is the fallback for aggregate sources. */
export function resolveRefreshApiKey(connection: ProviderConnectionDocument): string | undefined {
  const stored = connectionApiKey(connection);
  if (stored) return stored;
  if (connection.adapter === "openrouter") return openRouter.apiKey;
  if (connection.adapter === "artificial-analysis") return artificialAnalysis.apiKey;
  return undefined;
}

/** Key for an aggregate refresh that is not tied to one connection row. */
export async function resolveStoredOrEnvApiKey(
  db: Db,
  adapter: "openrouter" | "artificial-analysis",
): Promise<string | undefined> {
  const stored = await new ProviderConnectionRepository(db).findActiveByAdapter(adapter);
  if (stored) {
    const key = resolveRefreshApiKey(stored);
    if (key) return key;
  }
  return adapter === "openrouter" ? openRouter.apiKey : artificialAnalysis.apiKey;
}

export async function credentialsByCatalogProviderId(
  db: Db,
  providerIds: ObjectId[],
): Promise<Map<string, ResolvedInferenceCredentials | null>> {
  const unique = [...new Map(providerIds.map((id) => [id.toString(), id])).values()];
  if (unique.length === 0) return new Map();

  const providers = await db
    .collection<{ _id: ObjectId; slug: string }>(PROVIDERS_COLLECTION)
    .find({ _id: { $in: unique } }, { projection: { slug: 1 } })
    .toArray();

  const bySlug = new Map<string, Promise<ResolvedInferenceCredentials | null>>();
  const out = new Map<string, ResolvedInferenceCredentials | null>();
  for (const provider of providers) {
    let pending = bySlug.get(provider.slug);
    if (!pending) {
      pending = resolveInferenceCredentials(db, provider.slug);
      bySlug.set(provider.slug, pending);
    }
    out.set(provider._id.toString(), await pending);
  }
  return out;
}
