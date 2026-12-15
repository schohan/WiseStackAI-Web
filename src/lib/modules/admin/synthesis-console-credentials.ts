import type { Db } from "mongodb";
import {
  resolveInferenceCredentials,
  toInferenceCredentialWire,
  type ResolvedInferenceCredentials,
} from "../../features/model-ingestion/workflows/source-management/resolve-credentials";

type ResolveCredentials = (catalogProviderSlug: string) => Promise<ResolvedInferenceCredentials | null>;

function catalogSlug(inferenceId: string, providerSlug: unknown): string {
  if (typeof providerSlug === "string" && providerSlug.trim()) return providerSlug.trim();
  const slash = inferenceId.indexOf("/");
  return slash > 0 ? inferenceId.slice(0, slash) : inferenceId;
}

/** Fill a missing synthesis model key from the same provider connection the product path uses. */
export async function attachMissingSynthesisCredentials(
  body: Record<string, unknown>,
  resolve: ResolveCredentials,
): Promise<Record<string, unknown>> {
  const model = body.model;
  if (!model || typeof model !== "object" || Array.isArray(model)) return body;
  const record = model as Record<string, unknown>;
  const inferenceId = typeof record.inference_id === "string" ? record.inference_id.trim() : "";
  if (!inferenceId) return body;
  if (typeof record.api_key === "string" && record.api_key.trim()) return body;

  const wire = toInferenceCredentialWire(await resolve(catalogSlug(inferenceId, record.provider_slug)));
  if (!wire.api_key && !wire.adapter && !wire.api_base_url) return body;

  return {
    ...body,
    model: {
      ...record,
      ...(wire.adapter && record.adapter == null ? { adapter: wire.adapter } : {}),
      ...(wire.api_base_url && record.api_base_url == null ? { api_base_url: wire.api_base_url } : {}),
      ...(wire.api_key ? { api_key: wire.api_key } : {}),
    },
  };
}

export async function attachMissingSynthesisCredentialsFromDb(
  db: Db,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return attachMissingSynthesisCredentials(body, (slug) => resolveInferenceCredentials(db, slug));
}

/** Hide provider keys in the console echo of the outbound body. */
export function redactApiKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactApiKeys);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = key === "api_key" && typeof item === "string" && item ? "[redacted]" : redactApiKeys(item);
  }
  return out;
}
