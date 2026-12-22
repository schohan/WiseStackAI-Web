import { describe, expect, it } from "vitest";
import {
  runBenchmark,
  runtimeMessages,
  statusErrorMessage,
  type BenchmarkRunInput,
} from "../../../lib/features/benchmarks/workflows/runtime/benchmark-runtime";
import { normalizeDataset } from "../../../lib/features/benchmarks/workflows/runtime/dataset-normalizer";
import { InferenceError } from "../../../lib/features/benchmarks/workflows/runtime/inference-error";
import {
  createMockModelClient,
  mockVector,
  type ModelClient,
  type TurnResult,
} from "../../../lib/features/benchmarks/workflows/runtime/model-client";
import { MemoryUnitCheckpoints, unitKey } from "../../../lib/features/benchmarks/workflows/runtime/unit-checkpoints";
import { ChatError } from "../../../lib/modules/inference/chat-completion";

const caseOf = (id: string, input: unknown, expected: unknown, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "text_generation",
  input,
  expected: { type: "equals", value: expected },
  environment: {},
  metadata: {},
  tags: ["runtime"],
  ...extra,
});

const MODELS = [
  { modelId: "model_a", displayName: "Model A" },
  { modelId: "model_b", displayName: "Model B" },
];

const input = (patch: Partial<BenchmarkRunInput> = {}): BenchmarkRunInput => ({
  runId: "run_runtime",
  logIds: { benchmarkId: "run_runtime" },
  samples: [caseOf("case-1", "Q1", "answer one"), caseOf("case-2", "Q2", "answer two")],
  metrics: ["accuracy", "completeness"],
  matchingMode: "flexible",
  runsPerSample: 1,
  models: MODELS,
  ...patch,
});

const turn = (patch: Partial<TurnResult>): TurnResult => ({
  text: "",
  toolCalls: [],
  toolCallIds: [],
  isFinal: true,
  latencyMs: 1,
  tokenCount: 1,
  cost: 0,
  costFromProvider: false,
  ...patch,
});

/** A client whose turns come from `answer`; embedding and judging are not expected. */
function scripted(answer: Parameters<ModelClient["turn"]>[0] extends infer I ? (input: I) => Promise<TurnResult> : never): ModelClient {
  return {
    turn: answer,
    embed: async () => {
      throw new Error("not expected");
    },
    complete: async () => {
      throw new Error("not expected");
    },
  };
}

const deps = (client: ModelClient, extra: Partial<Parameters<typeof runBenchmark>[1]> = {}) => ({
  client,
  checkpoints: new MemoryUnitCheckpoints(),
  readFile: async () => null,
  ...extra,
});

describe("runBenchmark", () => {
  it("scores every case for every model, with a trace", async () => {
    const progress: number[] = [];
    const outcome = await runBenchmark(
      input(),
      deps(createMockModelClient("run_runtime"), { onProgress: (done) => void progress.push(done) }),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    expect(outcome.rows).toHaveLength(4);
    expect(new Set(outcome.rows.map((row) => row.model_id))).toEqual(new Set(["model_a", "model_b"]));
    expect(outcome.rows[0]!.scores.accuracy).toBeGreaterThan(0);
    expect(outcome.trace.length).toBeGreaterThan(0);
    expect(progress.at(-1)).toBe(4);
  });

  it("leaves a failed unit out and keeps the rest", async () => {
    const expected = '{"topic":"billing","queue":"subscriptions"}';
    const cases = ["routed", "failed-call"].map((id) => ({ ...caseOf(id, "Change my plan", expected), kind: "structured_output" }));
    const outcome = await runBenchmark(
      input({
        samples: cases,
        models: [MODELS[0]!],
        metrics: ["routing_ticket_pass", "routing_queue_match", "routing_valid_output"],
      }),
      deps(
        scripted(async ({ record }) => {
          if (record.id === "failed-call") throw new InferenceError("provider rejected the request", true);
          return turn({ text: expected });
        }),
      ),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    expect(outcome.rows).toHaveLength(1);
    expect(outcome).toMatchObject({ totalUnits: 2, failedUnits: 1 });
  });

  it("keeps the served host and the provider's cost", async () => {
    const outcome = await runBenchmark(
      input({ models: [MODELS[0]!], samples: [caseOf("c", "Q", "A")] }),
      deps(scripted(async () => turn({ text: "A", cost: 0.0042, costFromProvider: true, provider: "Azure", servedModel: "acme/alpha", generationId: "gen-1" }))),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    expect(outcome.rows[0]!.metadata).toMatchObject({ provider_cost_usd: 0.0042, provider: "Azure", served_model: "acme/alpha", generation_id: "gen-1" });
  });

  it("fails before any model call on an unknown metric or a missing judge", async () => {
    let calls = 0;
    const client = scripted(async () => {
      calls += 1;
      return turn({ text: "x" });
    });
    const unknown = await runBenchmark(input({ metrics: ["made_up_metric"] }), deps(client));
    expect(unknown.status).toBe("failed");
    const noJudge = await runBenchmark(input({ metrics: ["faithfulness"] }), deps(client));
    expect(noJudge).toEqual({ status: "failed", error: "judge model is required for llm_judge metrics" });
    expect(calls).toBe(0);
  });

  it("stops with the abort reason when cancelled", async () => {
    const controller = new AbortController();
    const many = Array.from({ length: 20 }, (_, i) => caseOf(`case-${i}`, `Q${i}`, `A${i}`));
    const pending = runBenchmark(input({ samples: many, concurrency: 2 }), deps(createMockModelClient("cancel"), { signal: controller.signal }));
    setTimeout(() => controller.abort("cancelled"), 30);
    await expect(pending).rejects.toBe("cancelled");
  });

  it("fails a run where every unit failed, naming a credit failure first", async () => {
    const failing = (message: string) => scripted(async () => {
      throw new InferenceError(message, true);
    });
    const gone = await runBenchmark(input({ models: [MODELS[0]!] }), deps(failing("model is no longer available")));
    expect(gone).toEqual({ status: "failed", error: "model is no longer available" });
    const credits = await runBenchmark(input({ models: [MODELS[0]!] }), deps(failing("Insufficient credits: balance 0, required 4")));
    expect(credits.status === "failed" && credits.error).toContain("Insufficient credits");
    expect(statusErrorMessage(["model is no longer available", "provider returned 402 insufficient credits"])).toBe(
      "provider returned 402 insufficient credits",
    );
  });

  it("retries a transient failure, but not a permanent one", async () => {
    const attempts = new Map<string, number>();
    const outcome = await runBenchmark(
      input({ models: [MODELS[0]!], maxAttempts: 3 }),
      deps(
        scripted(async ({ record }) => {
          const seen = (attempts.get(record.id) ?? 0) + 1;
          attempts.set(record.id, seen);
          if (record.id === "case-1" && seen < 3) throw new ChatError("upstream gone", 502);
          if (record.id === "case-2") throw new ChatError("bad request", 400);
          return turn({ text: "answer one" });
        }),
      ),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    expect(attempts.get("case-1")).toBe(3);
    expect(attempts.get("case-2")).toBe(1);
    expect(outcome.failedUnits).toBe(1);
    expect(outcome.trace.filter((event) => event.event_type === "error")).toHaveLength(3);
  });

  it("runs the tool loop with canned results and records each step", async () => {
    const seen: unknown[][] = [];
    let step = 0;
    const agentCase = {
      id: "agent-1",
      kind: "agent",
      input: [{ role: "user", content: "run tools" }],
      expected: {
        type: "equals",
        value: { expected_tools: [{ tool_name: "first", arguments: { id: 1 } }, { tool_name: "second", arguments: { id: 2 } }] },
      },
      environment: {
        tools: [{ name: "first", parameters: { type: "object" } }, { name: "second", parameters: { type: "object" } }],
        tool_fixtures: { first: { value: "one" }, second: { value: "two" } },
      },
      metadata: {},
      tags: ["agent"],
    };
    const outcome = await runBenchmark(
      input({ samples: [agentCase], models: [MODELS[0]!], metrics: ["task_success_rate"], maxAgentSteps: 3 }),
      deps(
        scripted(async ({ messages }) => {
          seen.push([...messages]);
          step += 1;
          if (step === 1) return turn({ toolCalls: [{ toolName: "second", arguments: { id: 2 } }], toolCallIds: ["p-1"], isFinal: false });
          if (step === 2) return turn({ toolCalls: [{ toolName: "first", arguments: { id: 1 } }], toolCallIds: [""], isFinal: false });
          return turn({ text: "done" });
        }),
      ),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    expect(outcome.rows[0]!.scores.task_success_rate).toBe(1);
    expect(seen[1]!.slice(-2)).toEqual([
      { role: "assistant", content: "", toolCalls: [{ id: "p-1", type: "function", function: { name: "second", arguments: '{"id":2}' } }] },
      { role: "tool", content: '{"value":"two"}', toolCallId: "p-1" },
    ]);
    const types = new Set(outcome.trace.map((event) => event.event_type));
    expect(types).toEqual(new Set(["state_update", "tool_call", "tool_result", "agent_message"]));
  });

  it("fails a unit that asks for a tool the case does not offer, or runs out of steps", async () => {
    const tools = (name: string) =>
      scripted(async () => turn({ toolCalls: [{ toolName: name, arguments: {} }], toolCallIds: [""], isFinal: false }));
    const agent = caseOf("a", "go", "done", { environment: { tools: [{ name: "lookup" }] } });
    const unavailable = await runBenchmark(input({ samples: [agent], models: [MODELS[0]!] }), deps(tools("delete_everything")));
    expect(unavailable).toEqual({ status: "failed", error: "model requested unavailable tool: delete_everything" });
    const endless = await runBenchmark(input({ samples: [agent], models: [MODELS[0]!], maxAgentSteps: 2 }), deps(tools("lookup")));
    expect(endless).toEqual({ status: "failed", error: "agent step budget exceeded" });
  });

  it("skips units a checkpoint already finished", async () => {
    const checkpoints = new MemoryUnitCheckpoints();
    let calls = 0;
    const client = scripted(async () => {
      calls += 1;
      return turn({ text: "answer one" });
    });
    const first = await runBenchmark(input({ models: [MODELS[0]!] }), { client, checkpoints, readFile: async () => null });
    expect(first.status).toBe("completed");
    expect(calls).toBe(2);
    checkpoints.docs.delete(unitKey(1, "model_a", 0));
    const resumed = await runBenchmark(input({ models: [MODELS[0]!] }), { client, checkpoints, readFile: async () => null });
    if (resumed.status !== "completed") throw new Error(resumed.error);
    expect(calls).toBe(3);
    expect(resumed.rows.map((row) => row.sample_index)).toEqual([0, 1]);
  });

  it("reads each case file once and sends it after the user's text", async () => {
    const read: string[] = [];
    const sent: unknown[] = [];
    const withImage = caseOf("receipt-1", "What is the total?", "$12.50", {
      files: [{ fileId: "f1", name: "r.png", mimeType: "image/png" }],
    });
    const outcome = await runBenchmark(input({ samples: [withImage] }), {
      client: scripted(async ({ messages }) => {
        sent.push(messages.at(-1));
        return turn({ text: "$12.50" });
      }),
      checkpoints: new MemoryUnitCheckpoints(),
      readFile: async (fileId) => {
        read.push(fileId);
        return Buffer.from("\x89PNG\r\n\x1a\nimg", "binary");
      },
    });
    expect(outcome.status).toBe("completed");
    expect(read).toEqual(["f1"]);
    expect(sent).toHaveLength(2);
    const content = (sent[0] as { content: Array<Record<string, any>> }).content;
    expect(content[0]).toEqual({ type: "text", text: "What is the total?" });
    expect(content[1]!.image_url.url).toMatch(/^data:image\/png;base64,/);
  });

  it("fails a unit whose file is gone, without calling the model", async () => {
    let calls = 0;
    const gone = caseOf("x", "Read it", "A", { files: [{ fileId: "f9", name: "scan.pdf", mimeType: "application/pdf" }] });
    const outcome = await runBenchmark(
      input({ samples: [gone], models: [MODELS[0]!] }),
      deps(scripted(async () => {
        calls += 1;
        return turn({ text: "A" });
      })),
    );
    expect(outcome).toEqual({ status: "failed", error: "scan.pdf is no longer kept" });
    expect(calls).toBe(0);
  });

  it("ranks retrieval cases and embeds the shared corpus once per model", async () => {
    const corpus = [
      { id: "refunds", text: "Refunds are issued to the original card within five business days." },
      { id: "shipping", text: "Standard shipping takes three to seven days across the country." },
      { id: "passwords", text: "Reset your password from the sign-in page using the emailed link." },
      { id: "invoices", text: "Download invoices from Billing, then choose the month you need." },
    ];
    const retrieval = (id: string, query: string, relevant: string[]) => ({
      id,
      kind: "retrieval",
      input: { query },
      context: { corpus },
      expected: { type: "equals", value: { relevant_ids: relevant } },
      environment: {},
      metadata: {},
      tags: [],
    });
    const embedded: string[] = [];
    const client: ModelClient = {
      turn: async () => {
        throw new Error("retrieval does not chat");
      },
      complete: async () => {
        throw new Error("no judge");
      },
      embed: async ({ model, texts }) => {
        embedded.push(...texts);
        return { vectors: texts.map((text) => mockVector(text, model.modelId)), tokenCount: texts.length, cost: 0, costFromProvider: false };
      },
    };
    const outcome = await runBenchmark(
      input({
        samples: [
          retrieval("refund", "How many days until refunds reach my card?", ["refunds"]),
          retrieval("password", "I forgot my password, how do I reset it from sign-in?", ["passwords"]),
          retrieval("invoice", "Where do I download last month's invoices in Billing?", ["invoices"]),
        ],
        metrics: ["recall_at_5", "mrr", "ndcg_at_5"],
        concurrency: 4,
      }),
      deps(client),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    expect(outcome.rows).toHaveLength(6);
    const relevant: Record<number, string[]> = { 0: ["refunds"], 1: ["passwords"], 2: ["invoices"] };
    for (const row of outcome.rows) {
      expect(Object.keys(row.scores).sort()).toEqual(["mrr", "ndcg_at_5", "recall_at_5"]);
      expect([...(row.evaluator_evidence!.ranked_ids as string[])].sort()).toEqual(["invoices", "passwords", "refunds", "shipping"]);
      expect(row.evaluator_evidence!.relevant_ids).toEqual(relevant[row.sample_index]);
      expect(row.scores.mrr).toBe(1);
    }
    expect(embedded).toHaveLength(2 * 4 + 6);
  });

  it("scores judge metrics with the mock judge in mock mode", async () => {
    const rag = {
      id: "rag-1",
      kind: "rag",
      input: { query: "What color is the sky?", retrieved_contexts: ["The sky is blue on a clear day."] },
      expected: { type: "equals", value: { text: "The sky is blue." } },
      environment: {},
      metadata: {},
      tags: [],
    };
    const outcome = await runBenchmark(
      input({
        samples: [rag],
        metrics: ["faithfulness", "answer_relevancy"],
        judge: { model: { modelId: "judge", displayName: "Judge" }, temperature: 0 },
      }),
      deps(createMockModelClient("judge-run")),
    );
    if (outcome.status !== "completed") throw new Error(outcome.error);
    for (const row of outcome.rows) {
      expect(row.scores.faithfulness).toBeGreaterThanOrEqual(0);
      expect(row.metadata.judge_tokens).toBeGreaterThan(0);
      expect(row.evaluator_evidence).toMatchObject({ prompt_template_id: "rag-claim-v1" });
    }
  });
});

describe("runtimeMessages", () => {
  it("passes retrieved chunks, numbered, not the reference context", () => {
    const [record] = normalizeDataset({
      samples: [
        {
          id: "rag-1",
          kind: "rag",
          input: {
            query: "Can I work remotely from California?",
            retrieved_contexts: [
              { id: "hr-remote-v3", source: "Remote Work Policy", content: "Employees may work remotely from approved US states: CA, NY, TX, WA, and CO." },
              { id: "hr-pto-v2", source: "PTO Policy", content: "Full-time employees accrue 15 PTO days per year." },
            ],
          },
          context: {
            reference_contexts: [{ id: "hr-remote-v3", source: "Remote Work Policy", content: "Employees may work remotely." }],
            reference_context_ids: ["hr-remote-v3"],
          },
          expected: { type: "equals", value: { text: "Yes.", citations: ["hr-remote-v3"] } },
          environment: {},
          metadata: {},
          tags: ["rag"],
        },
      ],
    }).records;
    const messages = runtimeMessages(record!);
    expect(messages.map((message) => message.role)).toEqual(["system", "user"]);
    const system = messages[0]!.content as string;
    expect(system.startsWith("[1] ")).toBe(true);
    expect(system).toContain("\n\n[2] ");
    expect(system).toContain("Remote Work Policy");
    expect(system).toContain("PTO Policy");
    expect(system).not.toContain("reference_contexts");
    expect(messages[1]!.content).toBe("Can I work remotely from California?");
  });

  it("applies a pinned prompt: slotted as the user message, plain as the system message", () => {
    const [record] = normalizeDataset({
      samples: [caseOf("c", "What is 2+2?", "4", { context: ["Arithmetic facts."] })],
    }).records;
    expect(runtimeMessages(record!, { templateId: "t", version: 1, body: "Answer: {{input}}" })).toEqual([
      { role: "user", content: "Answer: What is 2+2?" },
    ]);
    expect(runtimeMessages(record!, { templateId: "t", version: 1, body: "Be brief." })).toEqual([
      { role: "system", content: "Be brief.\n\nArithmetic facts." },
      { role: "user", content: "What is 2+2?" },
    ]);
    expect(runtimeMessages(record!)).toEqual([
      { role: "system", content: "Arithmetic facts." },
      { role: "user", content: "What is 2+2?" },
    ]);
  });
});
