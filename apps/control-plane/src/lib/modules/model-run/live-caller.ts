import type { Db } from "mongodb";
import {
  resolveInferenceCredentials,
  type ResolvedInferenceCredentials,
} from "../../features/model-ingestion/workflows/source-management/resolve-credentials";
import { chatCompletion, mimeFromImageUrl, type FetchLike } from "../inference/chat-completion";
import { llmRouter, type LlmRoute, type RouteKind } from "../inference/llm-routing";
import type { ModelCaller } from "./model-run";

export type CredentialCache = Map<string, Promise<ResolvedInferenceCredentials | null>>;

/**
 * Where to send a call to one model, with its provider connection's key. Credentials are
 * resolved here, in the worker, so no key is ever stored with a queued job.
 */
export async function resolveModelRoute(
  db: Db,
  model: { inferenceId: string; providerSlug: string; hostingOnly?: string[] },
  cache: CredentialCache = new Map(),
  kind: RouteKind = "chat",
): Promise<LlmRoute> {
  let resolved = cache.get(model.providerSlug);
  if (!resolved) {
    resolved = resolveInferenceCredentials(db, model.providerSlug);
    cache.set(model.providerSlug, resolved);
  }
  const creds = await resolved;
  return llmRouter().route({
    inferenceId: model.inferenceId,
    providerSlug: model.providerSlug,
    ...(creds?.adapter ? { adapter: creds.adapter } : {}),
    ...(creds?.apiKey ? { apiKey: creds.apiKey } : {}),
    ...(creds?.apiBaseUrl ? { apiBaseUrl: creds.apiBaseUrl } : {}),
    ...(model.hostingOnly ? { hostingOnly: model.hostingOnly } : {}),
  }, kind);
}

/**
 * Calls each model's provider. Credentials are resolved here, in the worker, from the same
 * provider connections the web app reads, so no key is ever stored with a queued job.
 */
export function createLiveCaller(db: Db, fetchFn?: FetchLike): ModelCaller {
  const credentials: CredentialCache = new Map();

  return async (model, _index, spec, signal) => {
    const route = await resolveModelRoute(db, model, credentials);
    const wantsImage = model.outputModalities?.length === 1 && model.outputModalities[0] === "image";
    const result = await chatCompletion(
      {
        route,
        prompt: spec.prompt,
        ...(spec.context ? { context: spec.context } : {}),
        ...(spec.attachments?.length ? { attachments: spec.attachments } : {}),
        ...(wantsImage ? { modalities: ["image"] } : {}),
        signal,
      },
      fetchFn,
    );
    const alt = spec.prompt.slice(0, 120) || undefined;
    const assets = result.images.map((url) => ({
      kind: "image" as const,
      url,
      ...(mimeFromImageUrl(url) ? { mimeType: mimeFromImageUrl(url) } : {}),
      ...(alt ? { alt } : {}),
    }));
    return {
      inferenceId: model.inferenceId,
      ...(result.text ? { text: result.text } : {}),
      ...(assets.length > 0 ? { assets } : {}),
      latencyMs: result.latencyMs,
      tokenCount: result.tokenCount,
      ...(result.usage ? { usage: result.usage } : {}),
    };
  };
}
