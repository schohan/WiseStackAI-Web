import type { MockConfig } from "./config";
import {
  chatCompletion,
  OpenRouterChatError,
  type ChatCompletionInput,
  type ChatCompletionResult,
  type OpenRouterChatConfig,
} from "./openrouter-chat";

export function chatUrlForAdapter(
  adapter: string | undefined,
  apiBaseUrl: string | undefined,
  fallbackChatUrl: string,
): string {
  if (!apiBaseUrl?.trim()) return fallbackChatUrl;
  const base = apiBaseUrl.trim().replace(/\/$/, "");
  if (base.endsWith("/chat/completions") || base.endsWith("/messages")) return base;
  if (adapter === "anthropic") return `${base}/messages`;
  return `${base}/chat/completions`;
}

export function nativeModelId(
  inferenceId: string,
  adapter: string | undefined,
  providerSlug?: string,
): string {
  if (!adapter || adapter === "openrouter") return inferenceId;
  if (providerSlug && inferenceId.startsWith(`${providerSlug}/`)) {
    return inferenceId.slice(providerSlug.length + 1);
  }
  const slash = inferenceId.indexOf("/");
  if (slash > 0) return inferenceId.slice(slash + 1);
  return inferenceId;
}

function anthropicText(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const content = (payload as { content?: unknown }).content;
  if (!Array.isArray(content)) return undefined;
  const parts = content
    .map((block) => {
      if (!block || typeof block !== "object") return "";
      const text = (block as { text?: unknown }).text;
      return typeof text === "string" ? text : "";
    })
    .filter(Boolean);
  return parts.join("\n");
}

/** Anthropic takes images and PDFs as base64 source blocks. */
function anthropicContent(input: ChatCompletionInput): string | Array<Record<string, unknown>> {
  if (!input.attachments?.length) return input.prompt;
  return [
    { type: "text", text: input.prompt },
    ...input.attachments.map((file) => {
      const data = file.dataUrl.slice(file.dataUrl.indexOf(",") + 1);
      const source = { type: "base64", media_type: file.mimeType, data };
      return file.mimeType.startsWith("image/") ? { type: "image", source } : { type: "document", source };
    }),
  ];
}

async function anthropicCompletion(
  config: OpenRouterChatConfig,
  input: ChatCompletionInput,
): Promise<ChatCompletionResult> {
  if (!config.apiKey.trim()) {
    throw new OpenRouterChatError("API key is not configured for this provider");
  }
  const timeout = AbortSignal.timeout(config.timeoutMs);
  const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
  const fetchFn = config.fetchFn ?? fetch;
  const started = Date.now();
  const res = await fetchFn(config.chatUrl, {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: 1024,
      ...(input.context?.trim() ? { system: input.context.trim() } : {}),
      messages: [{ role: "user", content: anthropicContent(input) }],
    }),
    signal,
  });
  const raw = await res.text().catch(() => "");
  if (!res.ok) {
    throw new OpenRouterChatError(`Anthropic request failed (${res.status})`, res.status);
  }
  let payload: unknown;
  try {
    payload = raw.length === 0 ? {} : JSON.parse(raw);
  } catch {
    throw new OpenRouterChatError("Anthropic returned invalid JSON");
  }
  const text = anthropicText(payload)?.trim();
  if (!text) throw new OpenRouterChatError("Empty response from model");
  return {
    text,
    latencyMs: Date.now() - started,
    tokenCount: 0,
  };
}

export type ProviderChatInput = ChatCompletionInput & {
  adapter?: string;
  apiKey?: string;
  apiBaseUrl?: string;
  providerSlug?: string;
};

export function createProviderChatFn(
  config: MockConfig,
): (input: ProviderChatInput) => Promise<ChatCompletionResult> {
  return async (input) => {
    const adapter = input.adapter ?? "openrouter";
    const apiKey =
      input.apiKey?.trim() ||
      (adapter === "openrouter" ? config.openRouterApiKey ?? "" : "");
    const model = nativeModelId(input.model, adapter, input.providerSlug);
    const chatConfig: OpenRouterChatConfig = {
      apiKey,
      chatUrl: chatUrlForAdapter(adapter, input.apiBaseUrl, config.openRouterChatUrl),
      httpReferer: config.openRouterHttpReferer,
      appTitle: config.openRouterAppTitle,
      timeoutMs: config.openRouterTimeoutMs,
      fetchFn: config.openRouterFetch,
      allowPlainModelId: adapter === "openai-compatible",
    };
    if (adapter === "anthropic") {
      return anthropicCompletion(chatConfig, { ...input, model });
    }
    return chatCompletion(chatConfig, { ...input, model });
  };
}
