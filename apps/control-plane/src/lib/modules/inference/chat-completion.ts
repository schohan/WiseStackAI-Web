/**
 * One chat completion against a route from `llmRouter()`: OpenRouter or another
 * OpenAI-compatible server, or Anthropic's Messages API.
 */
import { providerUsageFromWire, type ProviderUsage, type ProviderUsageWire } from "../../provider-usage";
import type { LlmRoute } from "./llm-routing";

const HTTP_REFERER = "https://wisestackai.com";
const APP_TITLE = "WiseStackAI Quick Compare";
const ANTHROPIC_VERSION = "2023-06-01";
const ANTHROPIC_DEFAULT_MAX_TOKENS = 1024;

/** OpenAI-style content part: `{type: "text", text}` or `{type: "image_url", image_url: {url}}`. */
export type ContentPart = Record<string, unknown>;

export interface ChatRequest {
  route: LlmRoute;
  prompt: string;
  /** Sent as the system message. */
  context?: string;
  /** Sent after the prompt in the user message, for example attached images. */
  attachments?: ContentPart[];
  /** Ask for these output kinds, for example `["image"]` for an image model. */
  modalities?: string[];
  /** Sampling temperature. The provider's default when unset. */
  temperature?: number;
  signal?: AbortSignal;
}

export interface ChatResult {
  text: string;
  /** Image URLs (usually data URLs) the model returned. */
  images: string[];
  latencyMs: number;
  tokenCount: number;
  usage?: ProviderUsage;
}

export class ChatError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Retrying would fail the same way, whatever the status says. */
    readonly permanent = false,
  ) {
    super(message);
    this.name = "ChatError";
  }

  /** Worth another attempt: no status (network), 429, or a 5xx, and not marked permanent. */
  get retryable(): boolean {
    if (this.permanent) return false;
    return this.status === undefined || this.status === 429 || this.status >= 500;
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export function isOpenRouterModelId(model: string): boolean {
  return model.includes("/") && !model.startsWith("__id/");
}

export async function chatCompletion(request: ChatRequest, fetchFn: FetchLike = fetch): Promise<ChatResult> {
  const { route } = request;
  if (!route.model) throw new ChatError("Model id is required", undefined, true);
  if (route.adapter === "openrouter" && !isOpenRouterModelId(route.model)) {
    throw new ChatError("Model id is not an OpenRouter id", undefined, true);
  }
  if (!route.apiKey.trim()) throw new ChatError("API key is not configured for this provider", undefined, true);

  const { headers, body } = route.adapter === "anthropic" ? anthropicRequest(request) : openAiRequest(request);
  const timeout = AbortSignal.timeout(route.timeoutMs);
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
  const started = performance.now();

  let response: Response;
  let raw: string;
  try {
    response = await fetchFn(route.url, { method: "POST", headers, body: JSON.stringify(body), signal });
    raw = await response.text();
  } catch (error) {
    if (request.signal?.aborted) throw request.signal.reason ?? error;
    if (timeout.aborted) {
      // A local server that ran out of time will run out again; a cloud provider may not.
      throw new ChatError(
        route.overridden
          ? `The local LLM server did not answer within ${route.timeoutMs / 1000}s. Raise LLM_OVERRIDE_TIMEOUT_MS for slow models.`
          : "Request timed out",
        undefined,
        route.overridden,
      );
    }
    throw new ChatError(error instanceof Error && error.message ? error.message : "Provider request failed");
  }

  const latencyMs = Math.round(performance.now() - started);
  if (response.status >= 400) {
    throw new ChatError(errorMessageFromBody(raw, response.status), response.status);
  }
  let payload: unknown;
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    throw new ChatError("Provider returned invalid JSON", response.status);
  }

  const text = (route.adapter === "anthropic" ? anthropicText(payload) : openAiText(payload)).trim();
  const images = imagesFromPayload(payload);
  if (!text && images.length === 0) throw new ChatError(emptyReplyMessage(payload), response.status);
  const usage = usageFromPayload(payload);
  return {
    text,
    images,
    latencyMs,
    tokenCount: usage?.totalTokens ?? usage?.completionTokens ?? 0,
    ...(usage ? { usage } : {}),
  };
}

function openAiRequest(request: ChatRequest) {
  const { route } = request;
  const messages: Array<{ role: string; content: unknown }> = [];
  const context = request.context?.trim();
  if (context) messages.push({ role: "system", content: context });
  messages.push({ role: "user", content: userContent(request) });
  const body: Record<string, unknown> = { model: route.model, messages, usage: { include: true } };
  if (request.temperature !== undefined) body.temperature = request.temperature;
  if (request.modalities?.length && !route.overridden) body.modalities = request.modalities;
  if (route.adapter === "openrouter" && route.hostingOnly?.length) {
    // Only the org's allowed hosts, never a fallback to another.
    body.provider = { only: route.hostingOnly, allow_fallbacks: false };
  }
  // Local reasoning models can spend the whole reply thinking on a CPU-bound server.
  if (route.overridden) body.reasoning_effort = "none";
  return {
    headers: {
      authorization: `Bearer ${route.apiKey}`,
      "content-type": "application/json",
      "http-referer": HTTP_REFERER,
      "x-title": APP_TITLE,
    },
    body,
  };
}

function anthropicRequest(request: ChatRequest) {
  const body: Record<string, unknown> = {
    model: request.route.model,
    max_tokens: ANTHROPIC_DEFAULT_MAX_TOKENS,
    messages: [{ role: "user", content: anthropicContent(userContent(request)) }],
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
  };
  const context = request.context?.trim();
  if (context) body.system = context;
  return {
    headers: {
      "x-api-key": request.route.apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      "content-type": "application/json",
    },
    body,
  };
}

function userContent(request: ChatRequest): string | ContentPart[] {
  return request.attachments?.length
    ? [{ type: "text", text: request.prompt }, ...request.attachments]
    : request.prompt;
}

const DATA_URL = /^data:([^;,]+);base64,(.*)$/s;

/** OpenAI-style parts as Anthropic blocks: images and PDFs become base64 or URL sources. */
export function anthropicContent(content: string | ContentPart[]): string | ContentPart[] {
  if (typeof content === "string") return content;
  return content.flatMap((part): ContentPart[] => {
    if (part.type === "text" && typeof part.text === "string") return [{ type: "text", text: part.text }];
    if (part.type === "image_url") {
      const url = (part.image_url as { url?: unknown } | undefined)?.url;
      if (typeof url !== "string") return [];
      const match = DATA_URL.exec(url);
      return [
        match
          ? { type: "image", source: { type: "base64", media_type: match[1], data: match[2] } }
          : { type: "image", source: { type: "url", url } },
      ];
    }
    if (part.type === "file") {
      const data = (part.file as { file_data?: unknown } | undefined)?.file_data;
      const match = typeof data === "string" ? DATA_URL.exec(data) : null;
      return match ? [{ type: "document", source: { type: "base64", media_type: match[1], data: match[2] } }] : [];
    }
    return [];
  });
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function firstChoice(payload: unknown): Record<string, unknown> | undefined {
  const choices = record(payload)?.choices;
  return Array.isArray(choices) ? record(choices[0]) : undefined;
}

function openAiText(payload: unknown): string {
  const content = record(firstChoice(payload)?.message)?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((part) => (typeof record(part)?.text === "string" ? [record(part)!.text as string] : []))
    .filter(Boolean)
    .join("\n");
}

function anthropicText(payload: unknown): string {
  const blocks = record(payload)?.content;
  if (!Array.isArray(blocks)) return "";
  return blocks
    .flatMap((block) => (typeof record(block)?.text === "string" ? [record(block)!.text as string] : []))
    .filter(Boolean)
    .join("\n");
}

function imageUrls(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    const row = record(item);
    const nested = record(row?.image_url)?.url;
    if (typeof nested === "string") return [nested];
    if (typeof row?.url === "string" && (row.type === "image_url" || row.type === "image")) return [row.url];
    return [];
  });
}

export function imagesFromPayload(payload: unknown): string[] {
  const message = record(firstChoice(payload)?.message);
  if (!message) return [];
  const content = Array.isArray(message.content)
    ? message.content.filter((part) => record(part)?.type === "image_url" || record(part)?.type === "image")
    : [];
  return [...imageUrls(message.images), ...imageUrls(content)];
}

/** The MIME type of a `data:image/...` URL, if it has one. */
export function mimeFromImageUrl(url: string): string | undefined {
  if (!url.startsWith("data:image/")) return undefined;
  const header = url.split(",", 1)[0]!;
  const semi = header.indexOf(";");
  return semi > 5 ? header.slice(5, semi) : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : undefined;
}

function nonNegative(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function usageFromPayload(payload: unknown): ProviderUsage | undefined {
  const body = record(payload);
  if (!body) return undefined;
  const usage = record(body.usage) ?? {};
  const choice = firstChoice(payload);
  const provider = typeof body.provider === "string" ? body.provider : record(body.provider)?.name ?? record(body.provider)?.id;
  const wire: ProviderUsageWire = {
    prompt_tokens: count(usage.prompt_tokens ?? usage.input_tokens),
    completion_tokens: count(usage.completion_tokens ?? usage.output_tokens),
    total_tokens: count(usage.total_tokens),
    cached_tokens: count(record(usage.prompt_tokens_details)?.cached_tokens),
    reasoning_tokens: count(record(usage.completion_tokens_details)?.reasoning_tokens),
    cost_usd: nonNegative(usage.cost ?? usage.cost_usd),
    finish_reason: nonEmpty(choice?.finish_reason ?? body.stop_reason),
    native_finish_reason: nonEmpty(choice?.native_finish_reason),
    generation_id: nonEmpty(body.id),
    model: nonEmpty(body.model),
    provider: nonEmpty(provider),
  };
  if (wire.total_tokens === undefined && wire.prompt_tokens !== undefined && wire.completion_tokens !== undefined) {
    wire.total_tokens = wire.prompt_tokens + wire.completion_tokens;
  }
  return providerUsageFromWire(wire);
}

export function errorMessageFromBody(body: string, status: number): string {
  const trimmed = body.trim();
  if (!trimmed) return `Provider request failed (${status})`;
  try {
    const parsed = record(JSON.parse(trimmed));
    const error = parsed?.error;
    if (typeof error === "string" && error.trim()) return error;
    const nested = record(error)?.message;
    if (typeof nested === "string" && nested.trim()) return nested;
    if (typeof parsed?.message === "string" && parsed.message.trim()) return parsed.message;
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return `Provider request failed (${status}): ${trimmed.slice(0, 200)}`;
}

/** Why a reply had no answer: a reasoning model can use its whole budget thinking. */
function emptyReplyMessage(payload: unknown): string {
  const message = record(firstChoice(payload)?.message);
  return message?.reasoning || message?.reasoning_content
    ? "The model used its whole reply on reasoning and returned no answer"
    : "Empty response from model";
}
