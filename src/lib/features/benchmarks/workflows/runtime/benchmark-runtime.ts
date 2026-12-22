/**
 * Runs a benchmark: every case × model × repeat ("unit") is answered, scored and checkpointed.
 * Units run concurrently, retry transient failures, and are skipped on a retried job once they
 * finished. A unit that keeps failing is left out; a run where every unit failed fails.
 */
import { sumCosts } from "../../../model-registry/workflows/catalog/model-pricing";
import type { ChatMessage, ChatTool } from "../../../../modules/inference/chat-completion";
import { templateSlots } from "../../../../prompt-template-render";
import type { BenchmarkTraceEvent } from "../runs/benchmark.schema";
import {
  scoreRecord,
  serializeExpectedOutput,
  validateMetrics,
  MetricValidationError,
  STANDARD_METRICS,
  type MatchingMode,
  type RecordScore,
} from "./benchmark-engine";
import { attachParts, CaseFileCache, type ReadCaseFile } from "./case-files";
import { numberChunks } from "./citations";
import {
  canonicalJson,
  criteriaList,
  normalizeDataset,
  retrievedContextTexts,
  userQueryText,
  type ExpectedToolCall,
  type NormalizedRecord,
} from "./dataset-normalizer";
import { parseFieldSchema, type FieldSpec } from "./field-scoring";
import { asInferenceError, InferenceError } from "./inference-error";
import { passagesFor, PROMPT_TEMPLATE_ID, scoreJudgeMetrics } from "./judge-metrics";
import { JUDGE_METRIC_IDS } from "./metric-ids";
import { MAX_CONCURRENCY } from "../runs/run-controls";
import type { BenchmarkModel, ModelClient, TurnResult } from "./model-client";
import { renderForRecord, type PromptTemplate } from "./prompt-render";
import { resultRow, type BenchmarkResultRow, type UnitResult } from "./result-rows";
import { firstHitRank, rankCorpus, rankedIdsFromOutput } from "./retrieval-scoring";
import { validateStructuredOutput } from "./structured-output";
import { TraceRecorder } from "./trace-recorder";
import { unitKey, type UnitCheckpointStore } from "./unit-checkpoints";

export const DEFAULT_CONCURRENCY = MAX_CONCURRENCY;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_MAX_AGENT_STEPS = 8;

/** Everything a run needs, rebuilt by the worker from the benchmark. Holds no credentials. */
export interface BenchmarkRunInput {
  runId: string;
  /** The benchmark and run, as log lines name them. */
  logIds: { benchmarkId: string; runId?: string };
  /** Dataset cases, as stored on the dataset version. */
  samples: unknown[];
  fieldSchema?: unknown;
  criteria?: string[];
  metrics: string[];
  matchingMode?: MatchingMode;
  runsPerSample: number;
  /** Candidates, in the benchmark's order. */
  models: BenchmarkModel[];
  judge?: { model: BenchmarkModel; temperature: number; promptTemplateId?: string };
  prompt?: PromptTemplate | null;
  concurrency?: number;
  /** Tries per unit, the first included. */
  maxAttempts?: number;
  maxAgentSteps?: number;
  budget?: { maxTokens?: number; maxCostUsd?: number };
  /** Sampling settings for candidate calls (temperature, max_tokens, seed, provider parameters). */
  inferenceSettings?: Record<string, unknown>;
}

export type RunOutcome =
  | {
      status: "completed";
      rows: BenchmarkResultRow[];
      trace: BenchmarkTraceEvent[];
      totalUnits: number;
      failedUnits: number;
    }
  | { status: "failed"; error: string };

export interface RuntimeDeps {
  client: ModelClient;
  checkpoints: UnitCheckpointStore;
  readFile: ReadCaseFile;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => Promise<void> | void;
}

const CREDIT_FAILURE = /insufficient[_\s-]*credits?|not enough credits/i;

/** The detail stored on a run where every unit failed. A credit failure wins: it is the one to act on. */
export function statusErrorMessage(errors: string[]): string {
  const unique: string[] = [];
  for (const item of errors) {
    const text = item.split(/\s+/).filter(Boolean).join(" ");
    if (text && !unique.includes(text)) unique.push(text.slice(0, 500));
  }
  const credit = unique.find((item) => CREDIT_FAILURE.test(item));
  if (credit) return credit.slice(0, 1000);
  return unique.length === 0 ? "all units failed" : unique.join("; ").slice(0, 1000);
}

// ── Messages and tools for one case ────────────────────────────────────

/**
 * Messages for one case. With slots, the rendered prompt is the whole user message (it carries
 * any context it names). Without slots, the prompt is the system message, followed by the
 * case's own context and messages.
 */
export function runtimeMessages(record: NormalizedRecord, template: PromptTemplate | null = null): ChatMessage[] {
  if (template && templateSlots(template.body).length > 0) {
    return [{ role: "user", content: renderForRecord(template, record) }];
  }
  const messages = caseMessages(record);
  if (!template) return messages;
  const caseSystem = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");
  return [
    { role: "system", content: caseSystem ? `${template.body}\n\n${caseSystem}` : template.body },
    ...messages.filter((message) => message.role !== "system"),
  ];
}

export function caseMessages(record: NormalizedRecord): ChatMessage[] {
  const retrieved = record.kind === "rag" ? retrievedContextTexts(record) : [];
  if (retrieved.length > 0) {
    return [
      { role: "system", content: numberChunks(retrieved) },
      { role: "user", content: userQueryText(record) },
    ];
  }
  const messages: ChatMessage[] = [];
  if (record.context?.length) {
    // Q&A chunks are numbered so answers can cite them; other context stays as written.
    messages.push({ role: "system", content: record.kind === "rag" ? numberChunks(record.context) : record.context.join("\n") });
  }
  const raw = record.rawInput;
  if (Array.isArray(raw) && raw.every((item) => item && typeof item === "object" && !Array.isArray(item))) {
    for (const item of raw as Array<Record<string, unknown>>) {
      const { role, content } = item;
      if ((role === "system" || role === "user" || role === "assistant") && typeof content === "string") {
        messages.push({ role, content });
      }
    }
  }
  if (!messages.some((message) => message.role === "user")) messages.push({ role: "user", content: record.input });
  return messages;
}

export function runtimeTools(record: NormalizedRecord): ChatTool[] {
  const raw = record.environment.tools;
  const tools: ChatTool[] = Array.isArray(raw)
    ? raw.flatMap((item) => {
        if (!item || typeof item !== "object" || typeof (item as Record<string, unknown>).name !== "string") return [];
        const { name, description, parameters } = item as Record<string, unknown>;
        return [
          {
            name: name as string,
            description: typeof description === "string" ? description : "",
            parameters:
              parameters && typeof parameters === "object" && !Array.isArray(parameters)
                ? (parameters as Record<string, unknown>)
                : { type: "object" },
          },
        ];
      })
    : [];
  return tools.length > 0 ? tools : record.expectedTools.map((tool) => ({ name: tool.toolName, parameters: { type: "object" } }));
}

/** The case's canned result for a tool, or an echo of the call. Tools never run for real. */
export function fixtureToolResult(record: NormalizedRecord, toolName: string, args: Record<string, unknown>): unknown {
  const fixtures = record.environment.tool_fixtures;
  if (fixtures && typeof fixtures === "object" && !Array.isArray(fixtures) && toolName in fixtures) {
    return (fixtures as Record<string, unknown>)[toolName];
  }
  return { ok: true, tool_name: toolName, arguments: args };
}

// ── The run ────────────────────────────────────────────────────────────

interface Answer extends Omit<TurnResult, "toolCallIds" | "isFinal"> {
  toolCalls: ExpectedToolCall[];
}

type UnitOutcome = { row: BenchmarkResultRow } | { error: string };

function positive(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

export async function runBenchmark(input: BenchmarkRunInput, deps: RuntimeDeps): Promise<RunOutcome> {
  const { client, checkpoints, signal } = deps;
  const normalized = normalizeDataset({ samples: input.samples });
  if (normalized.records.length === 0) return { status: "failed", error: "empty_dataset" };

  const metrics = input.metrics.length > 0 ? input.metrics : [...STANDARD_METRICS];
  try {
    validateMetrics(metrics, normalized.records);
  } catch (error) {
    if (error instanceof MetricValidationError) return { status: "failed", error: error.message.slice(0, 1000) };
    throw error;
  }
  const needsJudge = metrics.some((metric) => JUDGE_METRIC_IDS.has(metric));
  if (needsJudge && !input.judge) return { status: "failed", error: "judge model is required for llm_judge metrics" };

  const records = normalized.records;
  const fieldSchema: FieldSpec[] = parseFieldSchema(input.fieldSchema);
  const criteria = criteriaList(input.criteria);
  const matchingMode = input.matchingMode ?? "ordered";
  const sharedPassages = new Set(records.map((record) => JSON.stringify(passagesFor(record)))).size <= 1;
  const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS));
  const maxSteps = Math.max(1, Math.trunc(input.maxAgentSteps ?? DEFAULT_MAX_AGENT_STEPS));
  const concurrency = Math.min(DEFAULT_CONCURRENCY, Math.max(1, Math.trunc(input.concurrency ?? DEFAULT_CONCURRENCY)));
  const maxTokens = positive(input.budget?.maxTokens);
  const maxCost = positive(input.budget?.maxCostUsd);
  const recorder = new TraceRecorder(input.runId);
  const caseFiles = new CaseFileCache(deps.readFile);
  const unitErrors: string[] = [];

  // Retrieval: each corpus text is embedded once per model, then reused by every case.
  const corpusVectors = new Map<string, number[]>();
  const corpusLocks = new Map<string, Promise<unknown>>();

  const units = records.flatMap((record) =>
    input.models.flatMap((model) =>
      Array.from({ length: Math.max(1, input.runsPerSample) }, (_, runIndex) => ({ record, model, runIndex })),
    ),
  );
  const totalUnits = units.length;
  const rows: BenchmarkResultRow[] = [];
  const priorTrace: BenchmarkTraceEvent[] = [];
  let failedUnits = 0;

  const settled = new Map((await checkpoints.list()).filter((doc) => doc.state !== "running").map((doc) => [doc.unitKey, doc]));
  for (const doc of settled.values()) {
    if (doc.state === "succeeded" && doc.row) {
      rows.push(doc.row);
      priorTrace.push(...(doc.trace ?? []));
    } else {
      failedUnits += 1;
      if (doc.error) unitErrors.push(doc.error);
    }
  }
  await deps.onProgress?.(rows.length, totalUnits);

  // ── One unit ──

  const retrieve = async (record: NormalizedRecord, model: BenchmarkModel): Promise<Answer> => {
    const raw = record.rawInput;
    const query =
      raw && typeof raw === "object" && !Array.isArray(raw) && typeof (raw as Record<string, unknown>).query === "string"
        ? ((raw as Record<string, unknown>).query as string)
        : record.input;
    const started = performance.now();
    let tokens = 0;
    let cost: number | null = 0;
    let fromProvider = false;
    const previous = corpusLocks.get(model.modelId) ?? Promise.resolve();
    const embedCorpus = previous.catch(() => undefined).then(async () => {
      const missing = [...new Set(record.corpus.map(([, text]) => text))].filter(
        (text) => !corpusVectors.has(`${model.modelId}\u0000${text}`),
      );
      if (missing.length === 0) return;
      const corpus = await client.embed({ model, texts: missing, signal });
      missing.forEach((text, index) => corpusVectors.set(`${model.modelId}\u0000${text}`, corpus.vectors[index]!));
      tokens = corpus.tokenCount;
      cost = corpus.cost;
      fromProvider = corpus.costFromProvider;
    });
    corpusLocks.set(model.modelId, embedCorpus);
    await embedCorpus;
    const response = await client.embed({ model, texts: [query], signal });
    const documents = record.corpus.map(([id, text]): [string, number[]] => [id, corpusVectors.get(`${model.modelId}\u0000${text}`)!]);
    tokens += response.tokenCount;
    const total = sumCosts([cost, response.cost]);
    return {
      text: JSON.stringify(rankCorpus(response.vectors[0]!, documents)),
      toolCalls: [],
      latencyMs: Math.round(performance.now() - started),
      tokenCount: tokens,
      cost: total === null ? null : Math.round(total * 1e6) / 1e6,
      costFromProvider: fromProvider || response.costFromProvider,
      promptTokens: tokens,
      completionTokens: 0,
    };
  };

  /** Typed turns with canned tool results, until the model answers or a budget runs out. */
  const answer = async (record: NormalizedRecord, model: BenchmarkModel, runIndex: number, stepBase: string): Promise<Answer> => {
    if (record.kind === "retrieval") return retrieve(record, model);
    let messages = runtimeMessages(record, input.prompt ?? null);
    if (record.files.length > 0) messages = attachParts(messages, await caseFiles.partsFor(record.files));
    const tools = runtimeTools(record);
    const allowed = new Set(tools.map((tool) => tool.name));
    const actualTools: ExpectedToolCall[] = [];
    let totalTokens = 0;
    let totalCost: number | null = 0;
    /** What the calls so far are known to have cost, for the budget check. */
    let knownCost = 0;
    recorder.record({ eventType: "state_update", stepId: `${stepBase}:state:started`, payload: { state: "agent_started", max_steps: maxSteps } });
    for (let step = 0; step < maxSteps; step += 1) {
      const requestId = `${stepBase}:request:${step}`;
      recorder.record({
        eventType: "state_update",
        stepId: requestId,
        payload: { state: "model_request", step, message_count: messages.length, tool_count: tools.length },
      });
      const response = await client.turn({ record, model, runIndex, messages, tools, signal });
      totalTokens += response.tokenCount;
      totalCost = sumCosts([totalCost, response.cost]);
      knownCost += response.cost ?? 0;
      if (maxTokens !== undefined && totalTokens > maxTokens) throw new InferenceError("agent token budget exceeded", true);
      if (maxCost !== undefined && knownCost > maxCost) throw new InferenceError("agent cost budget exceeded", true);
      recorder.record({
        eventType: "state_update",
        stepId: `${stepBase}:response:${step}`,
        parentStepId: requestId,
        payload: {
          state: "model_response",
          step,
          tool_call_count: response.toolCalls.length,
          is_final: response.isFinal,
          token_count: response.tokenCount,
        },
      });

      if (response.toolCalls.length > 0) {
        const providerCalls = response.toolCalls.map((call, index) => ({
          id: response.toolCallIds[index] || `${stepBase}:tool:${step}:${index}`,
          type: "function",
          function: { name: call.toolName, arguments: canonicalJson(call.arguments) },
        }));
        messages = [...messages, { role: "assistant", content: response.text, toolCalls: providerCalls }];
        response.toolCalls.forEach((call, index) => {
          if (!allowed.has(call.toolName)) throw new InferenceError(`model requested unavailable tool: ${call.toolName}`, true);
          const callId = providerCalls[index]!.id;
          actualTools.push(call);
          recorder.record({
            eventType: "tool_call",
            stepId: callId,
            parentStepId: requestId,
            payload: { tool_name: call.toolName, arguments: call.arguments },
          });
          messages.push({ role: "tool", content: canonicalJson(fixtureToolResult(record, call.toolName, call.arguments)), toolCallId: callId });
          recorder.record({ eventType: "tool_result", stepId: `${callId}:result`, parentStepId: callId, payload: { tool_name: call.toolName, success: true } });
        });
        continue;
      }
      if (!response.isFinal) throw new InferenceError("agent response ended without a final answer", true);
      const schema = record.rawExpected.schema;
      if (record.kind === "structured_output" && schema && typeof schema === "object" && !Array.isArray(schema)) {
        validateStructuredOutput(response.text, schema as Record<string, unknown>);
      }
      recorder.record({ eventType: "state_update", stepId: `${stepBase}:state:completed`, payload: { state: "agent_completed", steps: step + 1 } });
      const { toolCallIds: _ids, isFinal: _final, ...rest } = response;
      return { ...rest, toolCalls: actualTools, tokenCount: totalTokens, cost: totalCost };
    }
    throw new InferenceError("agent step budget exceeded", true);
  };

  const score = async (
    record: NormalizedRecord,
    actual: Answer,
  ): Promise<{ score: RecordScore; evidence?: Record<string, unknown>; judgeTokens?: number }> => {
    const base = scoreRecord({ record, actualOutput: actual.text, actualTools: actual.toolCalls, metrics, matchingMode, fieldSchema });
    if (record.kind === "retrieval") {
      const ranked = rankedIdsFromOutput(actual.text);
      return {
        score: base,
        evidence: { ranked_ids: ranked, relevant_ids: [...record.relevantIds], first_relevant_rank: firstHitRank(record.relevantIds, ranked) },
      };
    }
    if (!input.judge || !needsJudge) return { score: base };
    const judge = input.judge;
    const judged = await scoreJudgeMetrics({
      record,
      actualOutput: actual.text,
      metrics,
      sharedPassages,
      templateId: judge.promptTemplateId || PROMPT_TEMPLATE_ID,
      criteria,
      caller: {
        completeText: ({ system, user }) => client.complete({ model: judge.model, system, user, temperature: judge.temperature, signal }),
      },
    });
    return {
      score: { ...base, scores: { ...base.scores, ...judged.scores } },
      evidence: judged.evidence,
      judgeTokens: judged.tokens,
    };
  };

  const runUnit = async (record: NormalizedRecord, model: BenchmarkModel, runIndex: number): Promise<UnitOutcome> => {
    const key = unitKey(record.index, model.modelId, runIndex);
    for (;;) {
      signal?.throwIfAborted();
      const attempt = await checkpoints.beginAttempt(key);
      if (attempt > maxAttempts) {
        await checkpoints.fail(key, "attempt_budget_exceeded");
        return { error: "attempt_budget_exceeded" };
      }
      try {
        const actual = await answer(record, model, runIndex, key);
        const scored = await score(record, actual);
        recorder.record({ eventType: "agent_message", stepId: `${key}:message`, payload: { text: actual.text } });
        const unit: UnitResult = {
          modelId: model.modelId,
          sampleIndex: record.index,
          runIndex,
          input: record.input,
          expectedOutput: serializeExpectedOutput(record),
          actualOutput: actual.text,
          scores: scored.score,
          latencyMs: actual.latencyMs,
          tokenCount: actual.tokenCount,
          cost: actual.cost,
          ...(actual.promptTokens !== undefined ? { promptTokens: actual.promptTokens } : {}),
          ...(actual.completionTokens !== undefined ? { completionTokens: actual.completionTokens } : {}),
          ...(actual.cachedTokens !== undefined ? { cachedTokens: actual.cachedTokens } : {}),
          ...(actual.reasoningTokens !== undefined ? { reasoningTokens: actual.reasoningTokens } : {}),
          ...(actual.costFromProvider && actual.cost !== null ? { providerCostUsd: actual.cost } : {}),
          ...(actual.finishReason ? { finishReason: actual.finishReason } : {}),
          ...(actual.nativeFinishReason ? { nativeFinishReason: actual.nativeFinishReason } : {}),
          ...(actual.generationId ? { generationId: actual.generationId } : {}),
          ...(actual.servedModel ? { servedModel: actual.servedModel } : {}),
          ...(actual.provider ? { provider: actual.provider } : {}),
          ...(scored.evidence ? { evaluatorEvidence: scored.evidence } : {}),
          ...(scored.judgeTokens !== undefined ? { judgeTokens: scored.judgeTokens } : {}),
        };
        const row = resultRow(unit);
        const prefix = `${key}:`;
        await checkpoints.succeed(
          key,
          row,
          recorder.events.filter((event) => event.step_id?.startsWith(prefix)),
        );
        return { row };
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        const failure = asInferenceError(error);
        if (!failure) throw error;
        recorder.record({
          eventType: "error",
          stepId: `${key}:retry:${attempt}`,
          payload: { attempt, permanent: failure.permanent, error: failure.message.slice(0, 300) },
        });
        if (failure.permanent || attempt >= maxAttempts) {
          await checkpoints.fail(key, failure.message);
          return { error: failure.message };
        }
      }
    }
  };

  // ── A pool of `concurrency` runners over the units not yet settled ──

  const queue = units.filter(({ record, model, runIndex }) => !settled.has(unitKey(record.index, model.modelId, runIndex)));
  let next = 0;
  let stopped: unknown = null;
  const runner = async () => {
    while (next < queue.length && stopped === null) {
      const { record, model, runIndex } = queue[next++]!;
      try {
        const outcome = await runUnit(record, model, runIndex);
        if ("row" in outcome) {
          rows.push(outcome.row);
          await deps.onProgress?.(rows.length, totalUnits);
        } else {
          failedUnits += 1;
          unitErrors.push(outcome.error.split(/\s+/).join(" ").trim().slice(0, 500) || "unit failed");
        }
      } catch (error) {
        stopped ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, runner));
  if (signal?.aborted) throw signal.reason;
  if (stopped !== null) throw stopped;

  if (rows.length === 0) return { status: "failed", error: statusErrorMessage(unitErrors) };
  rows.sort((a, b) => a.sample_index - b.sample_index || a.model_id.localeCompare(b.model_id) || a.run_index - b.run_index);
  return { status: "completed", rows, trace: [...priorTrace, ...recorder.events], totalUnits, failedUnits };
}
