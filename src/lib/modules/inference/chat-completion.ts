/**
 * One chat completion against a route from `llmRouter()`: OpenRouter or another
 * OpenAI-compatible server, or Anthropic's Messages API.
 */
import { providerUsageFromWire, type ProviderUsage, type ProviderUsageWire } from "../../provider-usage";
import { logger } from "../../shared/logger";
import type { LlmRoute } from "./llm-routing";

const HTTP_REFERER = "https://wisestackai.com";
const APP_TITLE = "WiseStackAI Quick Compare";
const ANTHROPIC_VERSION = "2023-06-01";
const ANTHROPIC_DEFAULT_MAX_TOKENS = 1024;

/** OpenAI-style content part: `{type: "text", text}` or `{type: "image_url", image_url: {url}}`. */
export type ContentPart = Record<string, unknown>;

/** One turn of a conversation, in OpenAI's shape. */
export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ContentPart[];
  /** A tool message: the call it answers. */
  toolCallId?: string;
  /** An assistant message: the tool calls it made, as the provider sent them. */
  toolCalls?: Array<Record<string, unknown>>;
}

/** A function the model may call. */
export interface ChatTool {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
  /** The provider's id for the call, when it sent one. */
  id?: string;
}

export interface ChatRequest {
  route: LlmRoute;
  /** The user message. Ignored when `messages` is set. */
  prompt?: string;
  /** Sent as the system message. Ignored when `messages` is set. */
  context?: string;
  /** Sent after the prompt in the user message, for example attached images. */
  attachments?: ContentPart[];
  /** A whole conversation, instead of `prompt` and `context`. */
  messages?: ChatMessage[];
  /** Functions the model may call. OpenAI-compatible routes only. */
  tools?: ChatTool[];
  /** Ask for these output kinds, for example `["image"]` for an image model. */
  modalities?: string[];
  /** Sampling temperature. The provider's default when unset. */
  temperature?: number;
  /** Longest reply, in tokens. The provider's default when unset (Anthropic: 1024). */
  maxTokens?: number;
  /** Sampling seed. Anthropic has none, so it is left out there. */
  seed?: number;
  signal?: AbortSignal;
}

export interface ChatResult {
  text: string;
  /** Image URLs (usually data URLs) the model returned. */
  images: string[];
  /** Tools the model asked to call. Empty when it answered. */
  toolCalls: ToolCall[];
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
  if (route.adapter === "anthropic" && request.tools?.length) {
    throw new ChatError("Calling tools needs an OpenAI-compatible provider; this model is called through Anthropic", undefined, true);
  }

  const messages = await messagesForRoute(conversation(request), route);
  const { headers, body } = route.adapter === "anthropic" ? anthropicRequest(request, messages) : openAiRequest(request, messages);
  const { payload, latencyMs, status } = await postJson(route, headers, body, request.signal, fetchFn);

  const text = (route.adapter === "anthropic" ? anthropicText(payload) : openAiText(payload)).trim();
  const images = imagesFromPayload(payload);
  const toolCalls = route.adapter === "anthropic" ? [] : toolCallsFromPayload(payload);
  if (!text && images.length === 0 && toolCalls.length === 0) throw new ChatError(emptyReplyMessage(payload), status);
  const usage = usageFromPayload(payload);
  return {
    text,
    images,
    toolCalls,
    latencyMs,
    tokenCount: usage?.totalTokens ?? usage?.completionTokens ?? 0,
    ...(usage ? { usage } : {}),
  };
}

export interface EmbeddingResult {
  /** One vector per input text, in input order. */
  vectors: number[][];
  latencyMs: number;
  tokenCount: number;
  usage?: ProviderUsage;
}

/** Every text through an OpenAI-compatible `/embeddings` endpoint in one request. */
export async function embedTexts(
  request: { route: LlmRoute; texts: string[]; displayName?: string; signal?: AbortSignal },
  fetchFn: FetchLike = fetch,
): Promise<EmbeddingResult> {
  const { route } = request;
  const name = request.displayName ?? route.model;
  if (route.adapter === "anthropic") throw new ChatError(`${name} has no embeddings API`, undefined, true);
  if (!route.apiKey.trim()) throw new ChatError("API key is not configured for this provider", undefined, true);
  const { payload, latencyMs } = await postJson(
    route,
    openAiHeaders(route),
    { model: route.model, input: request.texts },
    request.signal,
    fetchFn,
  );
  const rows = record(payload)?.data;
  const vectors = Array.isArray(rows)
    ? [...rows]
        .sort((a, b) => Number(record(a)?.index ?? 0) - Number(record(b)?.index ?? 0))
        .map((row) => record(row)?.embedding)
    : null;
  if (!vectors || !vectors.every((vector) => Array.isArray(vector) && vector.every((value) => typeof value === "number"))) {
    throw new ChatError(`${name} returned no embeddings. Is it an embedding model?`, undefined, true);
  }
  if (vectors.length !== request.texts.length || vectors.some((vector) => (vector as number[]).length === 0)) {
    throw new ChatError("Provider returned the wrong number of embeddings", undefined, true);
  }
  const usage = usageFromPayload(payload);
  return {
    vectors: vectors as number[][],
    latencyMs,
    tokenCount: usage?.totalTokens ?? usage?.promptTokens ?? 0,
    ...(usage ? { usage } : {}),
  };
}

async function postJson(
  route: LlmRoute,
  headers: Record<string, string>,
  body: unknown,
  callerSignal: AbortSignal | undefined,
  fetchFn: FetchLike,
): Promise<{ payload: unknown; latencyMs: number; status: number }> {
  // Cancelled while the request was being built: don't send it.
  if (callerSignal?.aborted) throw callerSignal.reason;
  const timeout = AbortSignal.timeout(route.timeoutMs);
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
  const started = performance.now();

  let response: Response;
  let raw: string;
  try {
    response = await fetchFn(route.url, { method: "POST", headers, body: JSON.stringify(body), signal });
    raw = await response.text();
  } catch (error) {
    if (callerSignal?.aborted) throw callerSignal.reason ?? error;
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
  try {
    return { payload: raw ? JSON.parse(raw) : {}, latencyMs, status: response.status };
  } catch {
    throw new ChatError("Provider returned invalid JSON", response.status);
  }
}

/** The request as messages: either the caller's conversation, or the context and prompt. */
function conversation(request: ChatRequest): ChatMessage[] {
  if (request.messages) return request.messages;
  const messages: ChatMessage[] = [];
  const context = request.context?.trim();
  if (context) messages.push({ role: "system", content: context });
  messages.push({ role: "user", content: userContent(request) });
  return messages;
}

/**
 * A local override server (Ollama, vLLM) takes only text and image parts, so attached documents
 * are sent as their extracted text.
 */
async function messagesForRoute(messages: ChatMessage[], route: LlmRoute): Promise<ChatMessage[]> {
  if (!route.overridden) return messages;
  return Promise.all(
    messages.map(async (message) =>
      Array.isArray(message.content)
        ? { ...message, content: await Promise.all(message.content.map((part) => (part.type === "file" ? fileAsText(part) : part))) }
        : message,
    ),
  );
}

async function fileAsText(part: ContentPart): Promise<ContentPart> {
  const file = record(part.file) ?? {};
  const name = typeof file.filename === "string" && file.filename ? file.filename : "attachment";
  const match = typeof file.file_data === "string" ? DATA_URL.exec(file.file_data) : null;
  let text = "";
  if (match) {
    try {
      // Loaded only here: the PDF and DOCX parsers are needed for this path alone.
      const { extractDocumentText } = await import("../../features/golden-synthesis/workflows/synthesis/document-text");
      text = await extractDocumentText(Buffer.from(match[2], "base64"), match[1], name);
    } catch (error) {
      logger.warn({ file: name, err: error }, "llm override file unreadable");
    }
  }
  return { type: "text", text: `[Attached file: ${name}]\n${text || "(no text could be extracted from this file)"}` };
}

function openAiHeaders(route: LlmRoute): Record<string, string> {
  return {
    authorization: `Bearer ${route.apiKey}`,
    "content-type": "application/json",
    "http-referer": HTTP_REFERER,
    "x-title": APP_TITLE,
  };
}

function openAiRequest(request: ChatRequest, conversation: ChatMessage[]) {
  const { route } = request;
  const messages = conversation.map((message) => ({
    role: message.role,
    content: message.content,
    ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}),
    ...(message.toolCalls?.length ? { tool_calls: message.toolCalls } : {}),
  }));
  const body: Record<string, unknown> = { model: route.model, messages, usage: { include: true } };
  if (request.tools?.length) {
    body.tools = request.tools.map((tool) => ({
      type: "function",
      function: { name: tool.name, description: tool.description ?? "", parameters: tool.parameters ?? { type: "object" } },
    }));
  }
  if (request.temperature !== undefined) body.temperature = request.temperature;
  if (request.maxTokens !== undefined) body.max_tokens = request.maxTokens;
  if (request.seed !== undefined) body.seed = request.seed;
  if (request.modalities?.length && !route.overridden) body.modalities = request.modalities;
  if (route.adapter === "openrouter" && route.hostingOnly?.length) {
    // Only the org's allowed hosts, never a fallback to another.
    body.provider = { only: route.hostingOnly, allow_fallbacks: false };
  }
  // Local reasoning models can spend the whole reply thinking on a CPU-bound server.
  if (route.overridden) body.reasoning_effort = "none";
  return { headers: openAiHeaders(route), body };
}

function textOf(content: string | ContentPart[]): string {
  if (typeof content === "string") return content;
  return content.flatMap((part) => (part.type === "text" && typeof part.text === "string" ? [part.text] : [])).join("\n");
}

/** Anthropic's Messages API: system prompt as a field, images and PDFs as base64 blocks. */
function anthropicRequest(request: ChatRequest, conversation: ChatMessage[]) {
  const system = conversation
    .filter((message) => message.role === "system")
    .map((message) => textOf(message.content))
    .join("\n\n")
    .trim();
  const body: Record<string, unknown> = {
    model: request.route.model,
    max_tokens: request.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
    messages: conversation
      .filter((message) => message.role === "user" || message.role === "assistant")
      .map((message) => ({ role: message.role, content: anthropicContent(message.content) })),
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
  };
  if (system) body.system = system;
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
  const prompt = request.prompt ?? "";
  return request.attachments?.length ? [{ type: "text", text: prompt }, ...request.attachments] : prompt;
}

/** The tool calls in an OpenAI-style reply. A malformed call fails the reply: retrying won't fix it. */
export function toolCallsFromPayload(payload: unknown): ToolCall[] {
  const raw = record(firstChoice(payload)?.message)?.tool_calls;
  if (!Array.isArray(raw)) return [];
  return raw.map((call) => {
    const fn = record(record(call)?.function);
    const name = fn?.name;
    if (typeof name !== "string" || !name.trim() || typeof fn?.arguments !== "string") {
      throw new ChatError("Provider returned an invalid tool call", undefined, true);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(fn.arguments);
    } catch {
      throw new ChatError("Provider returned invalid tool arguments", undefined, true);
    }
    const args = record(parsed);
    if (!args) throw new ChatError("Provider tool arguments must be an object", undefined, true);
    const id = record(call)?.id;
    return { name, arguments: args, ...(typeof id === "string" && id ? { id } : {}) };
  });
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
