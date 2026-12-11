import { describe, expect, it } from "vitest";
import {
  ChatError,
  chatCompletion,
  type ChatRequest,
  type FetchLike,
} from "../../../lib/modules/inference/chat-completion";
import type { LlmRoute } from "../../../lib/modules/inference/llm-routing";

const OPENROUTER: LlmRoute = {
  url: "https://openrouter.test/api/v1/chat/completions",
  model: "acme/alpha",
  apiKey: "sk-test",
  adapter: "openrouter",
  timeoutMs: 1_000,
  overridden: false,
};

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records the request and answers with `status` and `body`. */
function answer(status: number, body: unknown): { fetchFn: FetchLike; sent: Sent[] } {
  const sent: Sent[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  return { fetchFn, sent };
}

/** A fetch that never answers until its signal aborts. */
const hang: FetchLike = (_url, init) =>
  new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));

const request = (patch: Partial<ChatRequest> = {}): ChatRequest => ({ route: OPENROUTER, prompt: "Hi", ...patch });

async function chatError(promise: Promise<unknown>): Promise<ChatError> {
  const error = await promise.catch((err: unknown) => err);
  expect(error).toBeInstanceOf(ChatError);
  return error as ChatError;
}

describe("chatCompletion", () => {
  it("refuses a model id OpenRouter can't route, without calling it", async () => {
    const { fetchFn, sent } = answer(200, {});
    const error = await chatError(chatCompletion(request({ route: { ...OPENROUTER, model: "alpha" } }), fetchFn));
    expect(error.message).toBe("Model id is not an OpenRouter id");
    expect(error.retryable).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it("sends the prompt with its context and parses text, tokens and usage", async () => {
    const { fetchFn, sent } = answer(200, {
      id: "gen-1",
      model: "acme/alpha",
      provider: "Acme",
      choices: [{ message: { content: "Hello there" }, finish_reason: "stop" }],
      usage: {
        prompt_tokens: 6,
        completion_tokens: 8,
        total_tokens: 14,
        cost: 0.00002,
        prompt_tokens_details: { cached_tokens: 2 },
        completion_tokens_details: { reasoning_tokens: 1 },
      },
    });
    const result = await chatCompletion(request({ context: "Be brief." }), fetchFn);

    expect(result).toMatchObject({ text: "Hello there", images: [], tokenCount: 14 });
    expect(result.usage).toEqual({
      promptTokens: 6,
      completionTokens: 8,
      totalTokens: 14,
      cachedTokens: 2,
      reasoningTokens: 1,
      costUsd: 0.00002,
      finishReason: "stop",
      generationId: "gen-1",
      model: "acme/alpha",
      provider: "Acme",
    });
    expect(sent[0]?.headers.authorization).toBe("Bearer sk-test");
    expect(sent[0]?.body).toEqual({
      model: "acme/alpha",
      messages: [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Hi" },
      ],
      usage: { include: true },
    });
  });

  it("pins OpenRouter to the org's hosts with fallbacks off", async () => {
    const { fetchFn, sent } = answer(200, { choices: [{ message: { content: "ok" } }] });
    await chatCompletion(request({ route: { ...OPENROUTER, hostingOnly: ["azure"] } }), fetchFn);
    expect(sent[0]?.body.provider).toEqual({ only: ["azure"], allow_fallbacks: false });
  });

  it("maps HTTP errors to the provider's message, retrying only 429 and 5xx", async () => {
    const bad = await chatError(chatCompletion(request(), answer(400, { error: { message: "bad model" } }).fetchFn));
    expect([bad.message, bad.status, bad.retryable]).toEqual(["bad model", 400, false]);
    const limited = await chatError(chatCompletion(request(), answer(429, { error: "slow down" }).fetchFn));
    expect([limited.message, limited.retryable]).toEqual(["slow down", true]);
    const down = await chatError(chatCompletion(request(), answer(502, "upstream gone").fetchFn));
    expect([down.message, down.retryable]).toEqual(["Provider request failed (502): upstream gone", true]);
  });

  it("reports a cloud timeout as retryable and a local one as permanent", async () => {
    const cloud = await chatError(chatCompletion(request({ route: { ...OPENROUTER, timeoutMs: 20 } }), hang));
    expect([cloud.message, cloud.retryable]).toEqual(["Request timed out", true]);

    const local = await chatError(
      chatCompletion(request({ route: { ...OPENROUTER, adapter: "openai-compatible", overridden: true, timeoutMs: 20 } }), hang),
    );
    expect(local.message).toContain("LLM_OVERRIDE_TIMEOUT_MS");
    expect(local.retryable).toBe(false);
  });

  it("rethrows the caller's abort instead of a provider error", async () => {
    const controller = new AbortController();
    const pending = chatCompletion(request({ signal: controller.signal }), hang);
    controller.abort("cancelled");
    await expect(pending).rejects.toBe("cancelled");
  });

  it("names an empty reply, and one spent on reasoning", async () => {
    const empty = await chatError(chatCompletion(request(), answer(200, { choices: [{ message: { content: "" } }] }).fetchFn));
    expect(empty.message).toBe("Empty response from model");
    const reasoning = await chatError(
      chatCompletion(request(), answer(200, { choices: [{ message: { content: "", reasoning: "hmm" } }] }).fetchFn),
    );
    expect(reasoning.message).toBe("The model used its whole reply on reasoning and returned no answer");
  });

  it("asks for images and returns the ones the model made", async () => {
    const url = "data:image/png;base64,AAAA";
    const { fetchFn, sent } = answer(200, { choices: [{ message: { content: "", images: [{ image_url: { url } }] } }] });
    const result = await chatCompletion(request({ modalities: ["image"] }), fetchFn);
    expect(sent[0]?.body.modalities).toEqual(["image"]);
    expect(result.images).toEqual([url]);
  });

  it("speaks Anthropic's Messages API for an anthropic route", async () => {
    const { fetchFn, sent } = answer(200, { content: [{ type: "text", text: "Bonjour" }], usage: { input_tokens: 3, output_tokens: 2 } });
    const result = await chatCompletion(
      request({
        route: { ...OPENROUTER, adapter: "anthropic", model: "claude-test", url: "https://anthropic.test/v1/messages" },
        context: "French only.",
        attachments: [{ type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } }],
      }),
      fetchFn,
    );
    expect(result.text).toBe("Bonjour");
    expect(result.tokenCount).toBe(5);
    expect(sent[0]?.headers["x-api-key"]).toBe("sk-test");
    expect(sent[0]?.body).toEqual({
      model: "claude-test",
      max_tokens: 1024,
      system: "French only.",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Hi" },
            { type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } },
          ],
        },
      ],
    });
  });

  it("turns off hidden reasoning and image modalities on a local server", async () => {
    const { fetchFn, sent } = answer(200, { choices: [{ message: { content: "ok" } }] });
    await chatCompletion(
      request({ route: { ...OPENROUTER, adapter: "openai-compatible", model: "qwen3", overridden: true }, modalities: ["image"] }),
      fetchFn,
    );
    expect(sent[0]?.body.reasoning_effort).toBe("none");
    expect(sent[0]?.body.modalities).toBeUndefined();
  });
});
