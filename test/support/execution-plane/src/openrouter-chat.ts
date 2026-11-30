export const DEFAULT_OPENROUTER_CHAT_URL =
  "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_OPENROUTER_HTTP_REFERER = "https://wisestackai.com";
export const DEFAULT_OPENROUTER_APP_TITLE = "WiseStackAI Model Trials";
export const DEFAULT_OPENROUTER_TIMEOUT_MS = 60_000;

export class OpenRouterChatError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "OpenRouterChatError";
  }
}

export interface OpenRouterChatConfig {
  apiKey: string;
  chatUrl: string;
  httpReferer: string;
  appTitle: string;
  timeoutMs: number;
  fetchFn?: typeof fetch;
  /** OpenAI-compatible providers use plain model ids such as `gpt-4o`. */
  allowPlainModelId?: boolean;
}

/** An image or file sent after the prompt, as a data URL. */
export interface ChatAttachment {
  name: string;
  mimeType: string;
  dataUrl: string;
}

export interface ChatCompletionInput {
  model: string;
  prompt: string;
  context?: string;
  signal?: AbortSignal;
  attachments?: ChatAttachment[];
}

/** OpenAI-style user content: the prompt, then image_url or file parts. */
export function userContent(input: ChatCompletionInput): string | Array<Record<string, unknown>> {
  if (!input.attachments?.length) return input.prompt;
  return [
    { type: "text", text: input.prompt },
    ...input.attachments.map((file) =>
      file.mimeType.startsWith("image/")
        ? { type: "image_url", image_url: { url: file.dataUrl } }
        : { type: "file", file: { filename: file.name, file_data: file.dataUrl } },
    ),
  ];
}

export interface ChatCompletionUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  costUsd?: number;
  finishReason?: string;
  nativeFinishReason?: string;
  generationId?: string;
  model?: string;
  provider?: string;
}

export interface ChatCompletionResult {
  text: string;
  latencyMs: number;
  tokenCount: number;
  usage?: ChatCompletionUsage;
}

export function isOpenRouterModelId(id: string): boolean {
  return id.includes("/") && !id.startsWith("__id/");
}

function errorMessageFromBody(body: string, status: number): string {
  const trimmed = body.trim();
  if (!trimmed) return `OpenRouter request failed (${status})`;
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string" && parsed.error.trim()) return parsed.error;
    if (typeof parsed.error?.message === "string" && parsed.error.message.trim()) {
      return parsed.error.message;
    }
    if (typeof parsed.message === "string" && parsed.message.trim()) return parsed.message;
  } catch {
    // use raw body
  }
  return `OpenRouter request failed (${status}): ${trimmed.slice(0, 200)}`;
}

function contentFromPayload(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  const message = (choices[0] as { message?: { content?: unknown } } | undefined)?.message;
  const content = message?.content;
  if (typeof content === "string") return content;
  return undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegativeInt(value: unknown): number | undefined {
  const number = finiteNumber(value);
  if (number == null) return undefined;
  return Math.max(0, Math.round(number));
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function providerName(value: unknown): string | undefined {
  if (typeof value === "string") return text(value);
  if (value && typeof value === "object") {
    const record = value as { name?: unknown; id?: unknown };
    return text(record.name) ?? text(record.id);
  }
  return undefined;
}

export function usageFromPayload(payload: unknown): ChatCompletionUsage | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const record = payload as {
    id?: unknown;
    model?: unknown;
    provider?: unknown;
    usage?: {
      prompt_tokens?: unknown;
      completion_tokens?: unknown;
      total_tokens?: unknown;
      cost?: unknown;
      cost_usd?: unknown;
      prompt_tokens_details?: { cached_tokens?: unknown };
      completion_tokens_details?: { reasoning_tokens?: unknown };
    };
    choices?: Array<{ finish_reason?: unknown; native_finish_reason?: unknown }>;
  };
  const usage = record.usage ?? {};
  const choice = record.choices?.[0];
  const mapped: ChatCompletionUsage = {
    promptTokens: nonNegativeInt(usage.prompt_tokens),
    completionTokens: nonNegativeInt(usage.completion_tokens),
    totalTokens: nonNegativeInt(usage.total_tokens),
    cachedTokens: nonNegativeInt(usage.prompt_tokens_details?.cached_tokens),
    reasoningTokens: nonNegativeInt(usage.completion_tokens_details?.reasoning_tokens),
    costUsd: finiteNumber(usage.cost ?? usage.cost_usd),
    finishReason: text(choice?.finish_reason),
    nativeFinishReason: text(choice?.native_finish_reason),
    generationId: text(record.id),
    model: text(record.model),
    provider: providerName(record.provider),
  };
  if (mapped.costUsd != null && mapped.costUsd < 0) delete mapped.costUsd;
  return Object.values(mapped).some((value) => value != null) ? mapped : undefined;
}

function tokenCountFromPayload(payload: unknown): number {
  const usage = usageFromPayload(payload);
  if (!usage) return 0;
  return usage.totalTokens ?? usage.completionTokens ?? 0;
}

export async function chatCompletion(
  config: OpenRouterChatConfig,
  input: ChatCompletionInput,
): Promise<ChatCompletionResult> {
  if (!config.allowPlainModelId && !isOpenRouterModelId(input.model)) {
    throw new OpenRouterChatError("Model id is not an OpenRouter id");
  }
  if (!config.apiKey.trim()) {
    throw new OpenRouterChatError("API key is not configured for this provider");
  }

  const messages: Array<{ role: "system" | "user"; content: string | Array<Record<string, unknown>> }> = [];
  const context = input.context?.trim();
  if (context) {
    messages.push({ role: "system", content: context });
  }
  messages.push({ role: "user", content: userContent(input) });

  const timeout = AbortSignal.timeout(config.timeoutMs);
  const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
  const fetchFn = config.fetchFn ?? fetch;
  const started = Date.now();

  let res: Response;
  try {
    res = await fetchFn(config.chatUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
        "http-referer": config.httpReferer,
        "x-title": config.appTitle,
      },
      body: JSON.stringify({
        model: input.model,
        messages,
        usage: { include: true },
      }),
      signal,
    });
  } catch (err) {
    if (input.signal?.aborted) {
      throw err;
    }
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new OpenRouterChatError("Request timed out");
    }
    throw new OpenRouterChatError(
      err instanceof Error ? err.message : "OpenRouter request failed",
    );
  }

  const latencyMs = Date.now() - started;
  const raw = await res.text().catch(() => "");
  if (!res.ok) {
    throw new OpenRouterChatError(errorMessageFromBody(raw, res.status), res.status);
  }

  let payload: unknown;
  try {
    payload = raw.length === 0 ? {} : JSON.parse(raw);
  } catch {
    throw new OpenRouterChatError("OpenRouter returned invalid JSON");
  }

  const text = contentFromPayload(payload)?.trim();
  if (!text) {
    throw new OpenRouterChatError("Empty response from model");
  }

  const usage = usageFromPayload(payload);
  return {
    text,
    latencyMs,
    tokenCount: tokenCountFromPayload(payload),
    ...(usage ? { usage } : {}),
  };
}
