/**
 * Where each model call goes. Call sites ask `llmRouter()` for a route instead of working out
 * URLs, keys and wire formats themselves, so changing where calls go means adding a router
 * here, not touching the call sites.
 *
 * - CatalogRouter (default) sends each catalog model to its own provider: OpenRouter,
 *   Anthropic, or an OpenAI-compatible base URL.
 * - LocalOverrideRouter (LLM_OVERRIDE_URL set) sends every call to one OpenAI-compatible
 *   server, such as Ollama, vLLM or LM Studio on the local network.
 */
import { inference, openRouter } from "../../config";
import { logger } from "../../shared/logger";

export const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const LOCAL_OVERRIDE_API_KEY = "local-override";

export type ProviderAdapter = "openrouter" | "anthropic" | "openai-compatible";

/** The catalog model a caller wants to reach, with its resolved credentials. */
export interface LlmTarget {
  inferenceId: string;
  adapter?: string;
  apiKey?: string;
  apiBaseUrl?: string;
  providerSlug?: string;
  /** OpenRouter hosts the org allows for this model. Ignored by direct adapters. */
  hostingOnly?: string[];
}

/** Where to send one call and in which wire format. */
export interface LlmRoute {
  url: string;
  model: string;
  apiKey: string;
  adapter: ProviderAdapter;
  timeoutMs: number;
  hostingOnly?: string[];
  /** Sent to LLM_OVERRIDE_URL rather than the model's own provider. */
  overridden: boolean;
}

/** A chat completion, or an `/embeddings` call. */
export type RouteKind = "chat" | "embeddings";

export interface LlmRouter {
  route(target: LlmTarget, kind?: RouteKind): Promise<LlmRoute>;
}

/** OpenRouter takes `vendor/model`; direct providers take the id without the vendor prefix. */
export function nativeModelId(inferenceId: string, adapter?: string, providerSlug?: string): string {
  if (!adapter || adapter === "openrouter") return inferenceId;
  const prefix = providerSlug ? `${providerSlug}/` : "";
  if (prefix && inferenceId.startsWith(prefix)) return inferenceId.slice(prefix.length);
  const slash = inferenceId.indexOf("/");
  return slash > 0 ? inferenceId.slice(slash + 1) : inferenceId;
}

export function chatUrl(adapter: string | undefined, apiBaseUrl: string | undefined, fallback: string): string {
  const base = apiBaseUrl?.trim().replace(/\/+$/, "");
  if (!base) return fallback;
  if (base.endsWith("/chat/completions") || base.endsWith("/messages")) return base;
  return adapter === "anthropic" ? `${base}/messages` : `${base}/chat/completions`;
}

export function embeddingsUrl(apiBaseUrl: string | undefined, chatFallback: string): string {
  return `${apiRoot(apiBaseUrl?.trim() || chatFallback)}/embeddings`;
}

function apiRoot(url: string): string {
  let base = url.trim().replace(/\/+$/, "");
  for (const suffix of ["/chat/completions", "/embeddings", "/models"]) {
    if (base.endsWith(suffix)) base = base.slice(0, -suffix.length);
  }
  return base;
}

function adapterOf(value: string | undefined): ProviderAdapter {
  return value === "anthropic" || value === "openai-compatible" ? value : "openrouter";
}

export class CatalogRouter implements LlmRouter {
  async route(target: LlmTarget, kind: RouteKind = "chat"): Promise<LlmRoute> {
    const adapter = adapterOf(target.adapter);
    const key = target.apiKey || (adapter === "openrouter" ? openRouter.apiKey : undefined);
    const fallback = adapter === "anthropic" ? ANTHROPIC_MESSAGES_URL : openRouter.chatUrl;
    return {
      url: kind === "embeddings" ? embeddingsUrl(target.apiBaseUrl, openRouter.chatUrl) : chatUrl(adapter, target.apiBaseUrl, fallback),
      model: nativeModelId(target.inferenceId, target.adapter, target.providerSlug),
      apiKey: key ?? "",
      adapter,
      timeoutMs: openRouter.timeoutMs,
      ...(adapter === "openrouter" && target.hostingOnly?.length ? { hostingOnly: target.hostingOnly } : {}),
      overridden: false,
    };
  }
}

type ModelLister = (root: string, timeoutMs: number) => Promise<string[]>;

async function listModels(root: string, timeoutMs: number): Promise<string[]> {
  const response = await fetch(`${root}/models`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`GET ${root}/models answered ${response.status}`);
  const body = (await response.json()) as { data?: Array<{ id?: unknown }> };
  return (body.data ?? []).flatMap((row) => (typeof row.id === "string" ? [row.id] : []));
}

/**
 * Every call goes to one OpenAI-compatible server, whatever the catalog model. The model id
 * is picked from what the server serves (`GET /models`): the catalog id when the server has
 * a model by that name (so an alias proxy can map each catalog model), otherwise the first
 * chat model it lists, or for embeddings the first model whose id contains "embed".
 */
export class LocalOverrideRouter implements LlmRouter {
  private readonly root: string;
  private served: Promise<string[]> | null = null;

  constructor(
    baseUrl: string,
    private readonly timeoutMs: number,
    private readonly list: ModelLister = listModels,
  ) {
    this.root = apiRoot(baseUrl);
  }

  async route(target: LlmTarget, kind: RouteKind = "chat"): Promise<LlmRoute> {
    const native = nativeModelId(target.inferenceId, target.adapter, target.providerSlug);
    return {
      url: `${this.root}/${kind === "embeddings" ? "embeddings" : "chat/completions"}`,
      model: pickModel(await this.servedModels(), target.inferenceId, native, kind),
      apiKey: LOCAL_OVERRIDE_API_KEY,
      adapter: "openai-compatible",
      timeoutMs: this.timeoutMs,
      overridden: true,
    };
  }

  private servedModels(): Promise<string[]> {
    this.served ??= this.list(this.root, this.timeoutMs).then(
      (served) => {
        // An empty list may be a server still loading: ask again next time.
        if (served.length === 0) this.served = null;
        else logger.info({ url: this.root, models: served }, "llm override models");
        return served;
      },
      (error: unknown) => {
        this.served = null;
        logger.warn({ url: this.root, err: error }, "llm override model list failed");
        return [];
      },
    );
    return this.served;
  }
}

function pickModel(served: string[], inferenceId: string, native: string, kind: RouteKind = "chat"): string {
  // The server would not list its models: send the catalog id and let it decide.
  if (served.length === 0) return native;
  for (const wanted of [inferenceId, native]) if (served.includes(wanted)) return wanted;
  const embedders = served.filter((model) => model.toLowerCase().includes("embed"));
  if (kind === "embeddings") return (embedders.length > 0 ? embedders : served)[0]!;
  const chat = served.filter((model) => !embedders.includes(model));
  return (chat.length > 0 ? chat : served)[0]!;
}

let localRouter: { key: string; router: LocalOverrideRouter } | null = null;

/** The router for the current settings. The local router is shared so `/models` is read once. */
export function llmRouter(): LlmRouter {
  const url = inference.overrideUrl;
  if (!url) return new CatalogRouter();
  const key = `${url}|${inference.overrideTimeoutMs}`;
  if (localRouter?.key !== key) {
    localRouter = { key, router: new LocalOverrideRouter(url, inference.overrideTimeoutMs) };
  }
  return localRouter.router;
}
