import type { Db } from "mongodb";
import {
  resolveInferenceCredentials,
  type ResolvedInferenceCredentials,
} from "../../features/model-ingestion/workflows/source-management/resolve-credentials";
import { chatCompletion, mimeFromImageUrl, type FetchLike } from "../inference/chat-completion";
import { llmRouter } from "../inference/llm-routing";
import type { ModelCaller } from "./model-run";

/**
 * Calls each model's provider. Credentials are resolved here, in the worker, from the same
 * provider connections the web app reads, so no key is ever stored with a queued job.
 */
export function createLiveCaller(db: Db, fetchFn?: FetchLike): ModelCaller {
  const credentials = new Map<string, Promise<ResolvedInferenceCredentials | null>>();
  const router = llmRouter();

  return async (model, _index, spec, signal) => {
    let resolved = credentials.get(model.providerSlug);
    if (!resolved) {
      resolved = resolveInferenceCredentials(db, model.providerSlug);
      credentials.set(model.providerSlug, resolved);
    }
    const creds = await resolved;
    const route = await router.route({
      inferenceId: model.inferenceId,
      providerSlug: model.providerSlug,
      ...(creds?.adapter ? { adapter: creds.adapter } : {}),
      ...(creds?.apiKey ? { apiKey: creds.apiKey } : {}),
      ...(creds?.apiBaseUrl ? { apiBaseUrl: creds.apiBaseUrl } : {}),
      ...(model.hostingOnly ? { hostingOnly: model.hostingOnly } : {}),
    });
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
