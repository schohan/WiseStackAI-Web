import { describe, expect, it } from "vitest";
import {
  chatCompletion,
  isOpenRouterModelId,
  OpenRouterChatError,
  type OpenRouterChatConfig,
} from "../src/openrouter-chat";

const baseConfig: OpenRouterChatConfig = {
  apiKey: "test-key",
  chatUrl: "https://openrouter.ai/api/v1/chat/completions",
  httpReferer: "https://wisestackai.com",
  appTitle: "WiseStackAI Model Trials",
  timeoutMs: 5_000,
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("openrouter chat client", () => {
  it("rejects ids that are not OpenRouter model ids", () => {
    expect(isOpenRouterModelId("openai/gpt-4o")).toBe(true);
    expect(isOpenRouterModelId("__id/abc")).toBe(false);
    expect(isOpenRouterModelId("gpt-4o")).toBe(false);
  });

  it("returns text, latency, and token count on success", async () => {
    const result = await chatCompletion(
      {
        ...baseConfig,
        fetchFn: async (_url, init) => {
          const payload = JSON.parse(String(init?.body)) as {
            model: string;
            messages: Array<{ role: string; content: string }>;
          };
          expect(payload.model).toBe("acme/alpha");
          expect(payload.messages[0]).toEqual({ role: "system", content: "Be brief" });
          expect(payload.messages[1]?.role).toBe("user");
          return jsonResponse(200, {
            choices: [{ message: { content: " Gravity is a force. " } }],
            usage: { total_tokens: 14, completion_tokens: 8 },
          });
        },
      },
      { model: "acme/alpha", prompt: "What is gravity?", context: "Be brief" },
    );
    expect(result.text).toBe("Gravity is a force.");
    expect(result.tokenCount).toBe(14);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("maps HTTP errors to OpenRouterChatError", async () => {
    await expect(
      chatCompletion(
        {
          ...baseConfig,
          fetchFn: async () =>
            jsonResponse(429, { error: { message: "Rate limited" } }),
        },
        { model: "acme/alpha", prompt: "hello" },
      ),
    ).rejects.toMatchObject({
      name: "OpenRouterChatError",
      message: "Rate limited",
      status: 429,
    });
  });

  it("rejects empty model content", async () => {
    await expect(
      chatCompletion(
        {
          ...baseConfig,
          fetchFn: async () => jsonResponse(200, { choices: [{ message: { content: "  " } }] }),
        },
        { model: "acme/alpha", prompt: "hello" },
      ),
    ).rejects.toBeInstanceOf(OpenRouterChatError);
  });

  it("rejects synthetic scoring ids without calling fetch", async () => {
    let called = false;
    await expect(
      chatCompletion(
        {
          ...baseConfig,
          fetchFn: async () => {
            called = true;
            return jsonResponse(200, {});
          },
        },
        { model: "__id/abc123", prompt: "hello" },
      ),
    ).rejects.toThrow("Model id is not an OpenRouter id");
    expect(called).toBe(false);
  });

  it("maps timeouts to a short error", async () => {
    await expect(
      chatCompletion(
        {
          ...baseConfig,
          fetchFn: async () => {
            const err = new Error("aborted");
            err.name = "TimeoutError";
            throw err;
          },
        },
        { model: "acme/alpha", prompt: "hello" },
      ),
    ).rejects.toMatchObject({ message: "Request timed out" });
  });
});
