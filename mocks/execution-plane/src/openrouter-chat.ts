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
}

export interface ChatCompletionInput {
  model: string;
  prompt: string;
  context?: string;
  signal?: AbortSignal;
}

export interface ChatCompletionResult {
  text: string;
  latencyMs: number;
  tokenCount: number;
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

function tokenCountFromPayload(payload: unknown): number {
  if (!payload || typeof payload !== "object") return 0;
  const usage = (payload as { usage?: { total_tokens?: unknown; completion_tokens?: unknown } })
    .usage;
  if (!usage || typeof usage !== "object") return 0;
  if (typeof usage.total_tokens === "number" && Number.isFinite(usage.total_tokens)) {
    return Math.max(0, Math.round(usage.total_tokens));
  }
  if (
    typeof usage.completion_tokens === "number" &&
    Number.isFinite(usage.completion_tokens)
  ) {
    return Math.max(0, Math.round(usage.completion_tokens));
  }
  return 0;
}

export async function chatCompletion(
  config: OpenRouterChatConfig,
  input: ChatCompletionInput,
): Promise<ChatCompletionResult> {
  if (!isOpenRouterModelId(input.model)) {
    throw new OpenRouterChatError("Model id is not an OpenRouter id");
  }

  const messages: Array<{ role: "system" | "user"; content: string }> = [];
  const context = input.context?.trim();
  if (context) {
    messages.push({ role: "system", content: context });
  }
  messages.push({ role: "user", content: input.prompt });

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
      body: JSON.stringify({ model: input.model, messages }),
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

  return {
    text,
    latencyMs,
    tokenCount: tokenCountFromPayload(payload),
  };
}
