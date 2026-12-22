import type { Db } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { ChatError, chatCompletion, embedTexts, type FetchLike } from "../../../lib/modules/inference/chat-completion";
import type { LlmRoute } from "../../../lib/modules/inference/llm-routing";
import { LocalOverrideRouter } from "../../../lib/modules/inference/llm-routing";
import { makeRecord } from "../../../lib/features/benchmarks/workflows/runtime/dataset-normalizer";
import { scoreJudgeMetrics } from "../../../lib/features/benchmarks/workflows/runtime/judge-metrics";
import {
  createLiveModelClient,
  createMockModelClient,
  estimateCost,
  inferenceControls,
  mockVector,
  type BenchmarkModel,
} from "../../../lib/features/benchmarks/workflows/runtime/model-client";
import { structuredFixture, validateStructuredOutput } from "../../../lib/features/benchmarks/workflows/runtime/structured-output";
import { InferenceError } from "../../../lib/features/benchmarks/workflows/runtime/inference-error";
import { cosine } from "../../../lib/features/benchmarks/workflows/runtime/retrieval-scoring";

vi.mock("../../../lib/features/model-ingestion/workflows/source-management/resolve-credentials", () => ({
  resolveInferenceCredentials: async (_db: unknown, slug: string) =>
    slug === "keyless" ? null : { adapter: slug === "anthropic" ? "anthropic" : "openrouter", apiKey: "sk-test", source: "database" },
}));

const db = {} as Db;
const MODEL: BenchmarkModel = { modelId: "m1", displayName: "Model One", inferenceId: "acme/alpha", providerSlug: "acme" };
const ROUTE: LlmRoute = {
  url: "https://openrouter.test/api/v1/chat/completions",
  model: "acme/alpha",
  apiKey: "sk-test",
  adapter: "openrouter",
  timeoutMs: 1_000,
  overridden: false,
};

function answer(body: unknown, status = 200): { fetchFn: FetchLike; sent: Array<{ url: string; body: Record<string, unknown> }> } {
  const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchFn: FetchLike = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify(body), { status });
  };
  return { fetchFn, sent };
}

const toolReply = (args: string) => ({
  choices: [{ message: { content: "", tool_calls: [{ id: "call-1", function: { name: "lookup", arguments: args } }] } }],
  usage: { total_tokens: 4, prompt_tokens: 3, completion_tokens: 1 },
});

describe("chatCompletion conversations and tools", () => {
  it("sends typed turns and tools, and parses tool calls", async () => {
    const { fetchFn, sent } = answer(toolReply('{"id":"42"}'));
    const result = await chatCompletion(
      {
        route: ROUTE,
        messages: [
          { role: "user", content: "lookup 42" },
          { role: "assistant", content: "", toolCalls: [{ id: "c0", type: "function", function: { name: "x", arguments: "{}" } }] },
          { role: "tool", content: "{}", toolCallId: "c0" },
        ],
        tools: [{ name: "lookup", parameters: { type: "object" } }],
        maxTokens: 50,
      },
      fetchFn,
    );
    expect(result.toolCalls).toEqual([{ name: "lookup", arguments: { id: "42" }, id: "call-1" }]);
    const body = sent[0]!.body;
    expect(body.messages).toEqual([
      { role: "user", content: "lookup 42" },
      { role: "assistant", content: "", tool_calls: [{ id: "c0", type: "function", function: { name: "x", arguments: "{}" } }] },
      { role: "tool", content: "{}", tool_call_id: "c0" },
    ]);
    expect(body.tools).toEqual([{ type: "function", function: { name: "lookup", description: "", parameters: { type: "object" } } }]);
    expect(body.max_tokens).toBe(50);
  });

  it("fails a malformed tool call permanently", async () => {
    for (const args of ["not json", "[1]"]) {
      const error = await chatCompletion({ route: ROUTE, prompt: "x" }, answer(toolReply(args)).fetchFn).catch((err: unknown) => err);
      expect(error).toBeInstanceOf(ChatError);
      expect((error as ChatError).retryable).toBe(false);
    }
  });

  it("refuses tools on Anthropic and moves system turns into the system field", async () => {
    const anthropic = { ...ROUTE, adapter: "anthropic" as const, url: "https://anthropic.test/v1/messages" };
    const refused = await chatCompletion({ route: anthropic, prompt: "x", tools: [{ name: "t" }] }, answer({}).fetchFn).catch((e: unknown) => e);
    expect((refused as ChatError).retryable).toBe(false);

    const { fetchFn, sent } = answer({ content: [{ type: "text", text: "hi" }], usage: { input_tokens: 2, output_tokens: 1 } });
    await chatCompletion(
      { route: anthropic, messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Hello" }] },
      fetchFn,
    );
    expect(sent[0]!.body).toMatchObject({ system: "Be brief.", messages: [{ role: "user", content: "Hello" }] });
  });

  it("sends attached documents to a local override server as text", async () => {
    const { fetchFn, sent } = answer({ choices: [{ message: { content: "ok" } }] });
    const data = `data:text/plain;base64,${Buffer.from("The sky is green.").toString("base64")}`;
    await chatCompletion(
      {
        route: { ...ROUTE, adapter: "openai-compatible", overridden: true },
        messages: [{ role: "user", content: [{ type: "text", text: "Read it" }, { type: "file", file: { filename: "a.txt", file_data: data } }] }],
      },
      fetchFn,
    );
    const content = (sent[0]!.body.messages as Array<{ content: Array<{ type: string; text: string }> }>)[0]!.content;
    expect(content[1]).toEqual({ type: "text", text: "[Attached file: a.txt]\nThe sky is green." });
  });
});

describe("embedTexts", () => {
  const embedRoute = { ...ROUTE, url: "https://openrouter.test/api/v1/embeddings" };

  it("orders vectors by index", async () => {
    const { fetchFn, sent } = answer({ data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }], usage: { prompt_tokens: 4 } });
    const result = await embedTexts({ route: embedRoute, texts: ["a", "b"] }, fetchFn);
    expect(result.vectors).toEqual([[1, 0], [0, 1]]);
    expect(result.tokenCount).toBe(4);
    expect(sent[0]!.body).toEqual({ model: "acme/alpha", input: ["a", "b"] });
  });

  it("names a chat model used for embeddings, and a short reply", async () => {
    const none = await embedTexts({ route: embedRoute, texts: ["a"], displayName: "Alpha" }, answer({ choices: [] }).fetchFn).catch((e: unknown) => e);
    expect((none as ChatError).message).toBe("Alpha returned no embeddings. Is it an embedding model?");
    const short = await embedTexts({ route: embedRoute, texts: ["a", "b"] }, answer({ data: [{ index: 0, embedding: [1] }] }).fetchFn).catch((e: unknown) => e);
    expect((short as ChatError).message).toBe("Provider returned the wrong number of embeddings");
  });

  it("routes embeddings to /embeddings and an embedding model on a local server", async () => {
    const router = new LocalOverrideRouter("http://llm.test/v1", 1_000, async () => ["qwen3", "nomic-embed-text"]);
    expect(await router.route({ inferenceId: "acme/alpha" }, "embeddings")).toMatchObject({
      url: "http://llm.test/v1/embeddings",
      model: "nomic-embed-text",
    });
    expect((await router.route({ inferenceId: "acme/alpha" })).model).toBe("qwen3");
  });
});

describe("structured output", () => {
  const schema = {
    type: "object",
    required: ["answer", "confidence"],
    properties: { answer: { type: "string" }, confidence: { type: "number" }, tags: { type: "array", items: { type: "string" } } },
  };

  it("rejects a missing field, a wrong type and invalid JSON permanently", () => {
    expect(() => validateStructuredOutput('{"answer":"yes"}', schema)).toThrow(/missing required field\(s\): confidence/);
    expect(() => validateStructuredOutput('{"answer":"yes","confidence":"high"}', schema)).toThrow("$.confidence must be number");
    expect(() => validateStructuredOutput('{"answer":"y","confidence":1,"tags":[3]}', schema)).toThrow("$.tags[0] must be string");
    const error = (() => {
      try {
        validateStructuredOutput("nope", schema);
      } catch (err) {
        return err;
      }
    })();
    expect(error).toBeInstanceOf(InferenceError);
    expect((error as InferenceError).permanent).toBe(true);
  });

  it("builds a fixture that passes its own schema", () => {
    const fixture = structuredFixture(schema);
    expect(fixture).toEqual({ answer: "", confidence: 0, tags: [] });
    expect(() => validateStructuredOutput(JSON.stringify(fixture), schema)).not.toThrow();
  });
});

describe("mock model client", () => {
  const record = makeRecord({ index: 0, input: "hello", expectedOutput: "the quick brown fox jumps over the lazy dog" });

  it("answers the same way for the same run, case, model and repeat", async () => {
    const client = createMockModelClient("run_det");
    const turn = () => client.turn({ record, model: MODEL, runIndex: 0, messages: [], tools: [] });
    const [first, second] = [await turn(), await turn()];
    expect(first).toEqual(second);
    expect(first.text).toMatch(/^\[Mock response from Model One\] the quick/);
    expect(first.isFinal).toBe(true);
    expect(first.cost).toBe(estimateCost(MODEL, first.promptTokens!, first.completionTokens!));
  });

  it("calls the expected tools first, then answers once it has their results", async () => {
    const client = createMockModelClient("run_tools");
    const agent = makeRecord({ index: 1, input: "search", expectedOutput: "{}", expectedTools: [{ toolName: "search", arguments: { q: "cats" } }] });
    const first = await client.turn({ record: agent, model: MODEL, runIndex: 0, messages: [], tools: [] });
    expect(first.isFinal).toBe(false);
    expect(first.toolCalls.map((call) => call.toolName)).toEqual(["search"]);
    const next = await client.turn({ record: agent, model: MODEL, runIndex: 0, messages: [{ role: "tool", content: "{}", toolCallId: "mock-call-0" }], tools: [] });
    expect(next.isFinal).toBe(true);
  });

  it("answers a structured-output case with a fixture that fits the schema", async () => {
    const schema = { type: "object", required: ["answer"], properties: { answer: { type: "string" } } };
    const structured = makeRecord({ index: 2, input: "x", expectedOutput: "", kind: "structured_output", rawExpected: { schema } });
    const turn = await createMockModelClient("run").turn({ record: structured, model: MODEL, runIndex: 0, messages: [], tools: [] });
    expect(() => validateStructuredOutput(turn.text, schema)).not.toThrow();
  });

  it("embeds texts that share words closer together", async () => {
    const [cats, kittens, tax] = ["cats chase mice", "cats chase small mice", "quarterly tax filing deadline"].map((text) => mockVector(text, "m1"));
    expect(cosine(cats!, kittens!)).toBeGreaterThan(cosine(cats!, tax!));
    expect(mockVector("a b c", "m1")).toHaveLength(64);
  });

  it("answers every judge prompt in a shape the judge can score", async () => {
    const client = createMockModelClient("run");
    const rag = makeRecord({
      index: 0,
      input: "What color is the sky?",
      expectedOutput: "The sky is blue.",
      kind: "rag",
      reference: "The sky is blue.",
      context: ["The sky is blue on a clear day."],
      referenceContexts: ["The sky is blue on a clear day."],
      rubric: ["Names a color"],
    });
    const result = await scoreJudgeMetrics({
      record: rag,
      actualOutput: "The sky is blue [1].",
      metrics: ["faithfulness", "factual_correctness", "answer_relevancy", "citation_accuracy", "rubric_score", "contextual_relevancy"],
      caller: { completeText: ({ system, user }) => client.complete({ model: MODEL, system, user, temperature: 0 }) },
      sharedPassages: false,
    });
    for (const metric of ["faithfulness", "factual_correctness", "answer_relevancy", "citation_accuracy", "rubric_score"]) {
      expect(result.scores[metric], metric).toBeGreaterThanOrEqual(0);
    }
    expect(result.scores.faithfulness).toBe(1);
    expect(result.tokens).toBeGreaterThan(0);
  });
});

describe("live model client", () => {
  it("resolves credentials in the worker and returns tool calls with ids", async () => {
    const { fetchFn, sent } = answer(toolReply('{"id":"42"}'));
    const client = createLiveModelClient(db, inferenceControls({ temperature: 0.2, max_tokens: 64 }), fetchFn);
    const turn = await client.turn({
      record: makeRecord({ index: 0, input: "lookup", expectedOutput: "" }),
      model: { ...MODEL, pricing: { input1kTokens: 1, output1kTokens: 2 } },
      runIndex: 0,
      messages: [{ role: "user", content: "lookup 42" }],
      tools: [{ name: "lookup" }],
    });
    expect(turn).toMatchObject({ isFinal: false, toolCalls: [{ toolName: "lookup", arguments: { id: "42" } }], toolCallIds: ["call-1"] });
    expect(turn.costFromProvider).toBe(false);
    expect(turn.cost).toBe(0.005);
    expect(sent[0]!.body).toMatchObject({ temperature: 0.2, max_tokens: 64 });
  });

  it("knows a router's cost only when the provider reports it", async () => {
    const router = { ...MODEL, pricing: { input1kTokens: -1000, output1kTokens: -1000 } };
    const run = async (usage: Record<string, unknown>) => {
      const client = createLiveModelClient(db, inferenceControls({}), answer({ choices: [{ message: { content: "ok" } }], usage }).fetchFn);
      return client.turn({ record: makeRecord({ index: 0, input: "x", expectedOutput: "" }), model: router, runIndex: 0, messages: [{ role: "user", content: "x" }], tools: [] });
    };
    expect(await run({ prompt_tokens: 3, completion_tokens: 1 })).toMatchObject({ cost: null, costFromProvider: false });
    expect(await run({ prompt_tokens: 3, completion_tokens: 1, cost: 0.0004 })).toMatchObject({ cost: 0.0004, costFromProvider: true });
  });

  it("sends the seed, gives up after the chosen wait, and keeps both from the judge", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { fetchFn, sent } = answer({ choices: [{ message: { content: "ok" } }], usage: {} });
    const client = createLiveModelClient(db, inferenceControls({ seed: 7, timeout_seconds: 12, max_tokens: 64 }), fetchFn);
    await client.turn({ record: makeRecord({ index: 0, input: "x", expectedOutput: "" }), model: MODEL, runIndex: 0, messages: [{ role: "user", content: "x" }], tools: [] });
    expect(sent[0]!.body).toMatchObject({ seed: 7, max_tokens: 64 });
    expect(timeout).toHaveBeenLastCalledWith(12_000);

    await client.complete({ model: MODEL, system: "judge", user: "x", temperature: 0 });
    expect(sent[1]!.body).not.toHaveProperty("seed");
    expect(sent[1]!.body).not.toHaveProperty("max_tokens");
    expect(timeout).not.toHaveBeenLastCalledWith(12_000);
    timeout.mockRestore();
  });

  it("names the model when no key is configured, without calling it", async () => {
    const { fetchFn, sent } = answer({});
    const client = createLiveModelClient(db, {}, fetchFn);
    const error = await client
      .turn({ record: makeRecord({ index: 0, input: "x", expectedOutput: "" }), model: { ...MODEL, providerSlug: "keyless" }, runIndex: 0, messages: [], tools: [] })
      .catch((err: unknown) => err);
    expect(error).toBeInstanceOf(InferenceError);
    expect((error as InferenceError).permanent).toBe(true);
    expect((error as InferenceError).message).toMatch(/Model One \(acme\/alpha\).*OpenRouter/);
    expect(sent).toHaveLength(0);
  });
});
