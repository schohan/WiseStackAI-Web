/**
 * How a benchmark run reaches models: candidate turns (with tools), embeddings for retrieval
 * cases, and judge prompts. The live client calls providers; the mock client answers from the
 * case itself, deterministically, so a mock run exercises the real scoring.
 */
import type { Db } from "mongodb";
import {
  chatCompletion,
  embedTexts,
  type ChatMessage,
  type ChatTool,
  type FetchLike,
} from "../../../../modules/inference/chat-completion";
import type { RouteKind } from "../../../../modules/inference/llm-routing";
import { resolveModelRoute, type CredentialCache } from "../../../../modules/model-run/live-caller";
import { hasKnownPrice } from "../../../model-registry/workflows/catalog/model-pricing";
import { seededRng } from "../../../../shared/seeded-rng";
import type { ExpectedToolCall, NormalizedRecord } from "./dataset-normalizer";
import { InferenceError } from "./inference-error";
import { structuredFixture } from "./structured-output";

export interface ModelPricing {
  input1kTokens: number;
  output1kTokens: number;
}

/** A model in a run: a candidate or the judge. */
export interface BenchmarkModel {
  modelId: string;
  displayName: string;
  inferenceId?: string;
  providerSlug?: string;
  /** OpenRouter hosts the org allows for this model. */
  hostingOnly?: string[];
  pricing?: ModelPricing;
  latencyP50Ms?: number;
}

export interface TurnResult {
  text: string;
  toolCalls: ExpectedToolCall[];
  /** The provider's id per tool call, `""` when it sent none. */
  toolCallIds: string[];
  /** False when the model asked for tools and expects their results. */
  isFinal: boolean;
  latencyMs: number;
  tokenCount: number;
  /** Null when the provider reported none and the model has no known price. */
  cost: number | null;
  /** The provider reported `cost`; otherwise it is estimated from the model's prices. */
  costFromProvider: boolean;
  promptTokens?: number;
  completionTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  finishReason?: string;
  nativeFinishReason?: string;
  provider?: string;
  generationId?: string;
  servedModel?: string;
}

export interface EmbedResult {
  vectors: number[][];
  tokenCount: number;
  cost: number | null;
  costFromProvider: boolean;
}

export interface ModelClient {
  turn(input: {
    record: NormalizedRecord;
    model: BenchmarkModel;
    runIndex: number;
    messages: ChatMessage[];
    tools: ChatTool[];
    signal?: AbortSignal;
  }): Promise<TurnResult>;
  embed(input: { model: BenchmarkModel; texts: string[]; signal?: AbortSignal }): Promise<EmbedResult>;
  /** One judge prompt. */
  complete(input: {
    model: BenchmarkModel;
    system: string;
    user: string;
    temperature: number;
    signal?: AbortSignal;
  }): Promise<{ text: string; tokenCount: number }>;
}

/** Sampling settings from the benchmark config, applied to candidate calls. */
export interface InferenceControls {
  temperature?: number;
  maxTokens?: number;
  /** Sent to providers that take one (Anthropic doesn't). */
  seed?: number;
  /** Longest wait for one reply; the route's own limit when unset. */
  timeoutMs?: number;
}

export function inferenceControls(settings: Record<string, unknown> | undefined): InferenceControls {
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
  const temperature = number(settings?.temperature);
  const maxTokens = number(settings?.max_tokens ?? settings?.maxTokens);
  const seed = number(settings?.seed);
  const timeoutSeconds = number(settings?.timeout_seconds);
  return {
    ...(temperature !== undefined ? { temperature } : {}),
    ...(maxTokens !== undefined ? { maxTokens: Math.max(0, Math.trunc(maxTokens)) } : {}),
    ...(seed !== undefined ? { seed: Math.trunc(seed) } : {}),
    ...(timeoutSeconds !== undefined && timeoutSeconds > 0 ? { timeoutMs: Math.round(timeoutSeconds * 1000) } : {}),
  };
}

const DEFAULT_PRICING: ModelPricing = { input1kTokens: 0.001, output1kTokens: 0.002 };

/** Cost from token counts and the model's catalog prices, for providers that don't report one. Null for a router: its price varies. */
export function estimateCost(model: BenchmarkModel, promptTokens: number, completionTokens: number): number | null {
  const pricing = model.pricing ?? DEFAULT_PRICING;
  if (!hasKnownPrice(pricing)) return null;
  return Math.round(((promptTokens / 1000) * pricing.input1kTokens + (completionTokens / 1000) * pricing.output1kTokens) * 1e6) / 1e6;
}

function modelLabel(model: BenchmarkModel): string {
  const id = model.inferenceId?.trim() ?? model.modelId;
  const name = model.displayName.trim();
  return name && name !== id ? `${name} (${id})` : id;
}

// ── Live ───────────────────────────────────────────────────────────────

/** Calls each model's provider, with credentials resolved here in the worker. */
export function createLiveModelClient(db: Db, controls: InferenceControls = {}, fetchFn?: FetchLike): ModelClient {
  const credentials: CredentialCache = new Map();

  const routeFor = async (model: BenchmarkModel, kind: RouteKind = "chat") => {
    if (!model.inferenceId?.trim() || !model.providerSlug) {
      throw new InferenceError(`${model.displayName} has no inference id in the model catalog`, true);
    }
    const route = await resolveModelRoute(
      db,
      { inferenceId: model.inferenceId, providerSlug: model.providerSlug, ...(model.hostingOnly ? { hostingOnly: model.hostingOnly } : {}) },
      credentials,
      kind,
    );
    if (!route.apiKey.trim()) {
      throw new InferenceError(
        route.adapter === "openrouter"
          ? `API key is not configured for ${modelLabel(model)}. It is called through OpenRouter, but there is no OpenRouter connection or OPENROUTER_API_KEY.`
          : `API key is not configured for ${modelLabel(model)} (${route.adapter}).`,
        true,
      );
    }
    return route;
  };

  /** The wait the person chose covers the models being compared, not the judge. */
  const candidateRoute = async (model: BenchmarkModel, kind: RouteKind = "chat") => {
    const route = await routeFor(model, kind);
    return controls.timeoutMs !== undefined ? { ...route, timeoutMs: controls.timeoutMs } : route;
  };

  return {
    async turn({ model, messages, tools, signal }) {
      const route = await candidateRoute(model);
      const result = await chatCompletion(
        {
          route,
          messages,
          ...(tools.length > 0 ? { tools } : {}),
          ...(controls.temperature !== undefined ? { temperature: controls.temperature } : {}),
          ...(controls.maxTokens !== undefined ? { maxTokens: controls.maxTokens } : {}),
          ...(controls.seed !== undefined ? { seed: controls.seed } : {}),
          signal,
        },
        fetchFn,
      );
      const usage = result.usage;
      const promptTokens = usage?.promptTokens;
      const completionTokens = usage?.completionTokens;
      const reported = usage?.costUsd;
      return {
        text: result.text,
        toolCalls: result.toolCalls.map((call) => ({ toolName: call.name, arguments: call.arguments })),
        toolCallIds: result.toolCalls.map((call) => call.id ?? ""),
        isFinal: result.toolCalls.length === 0,
        latencyMs: result.latencyMs,
        tokenCount: result.tokenCount || (promptTokens ?? 0) + (completionTokens ?? 0),
        cost: reported ?? estimateCost(model, promptTokens ?? 0, completionTokens ?? 0),
        costFromProvider: reported !== undefined,
        ...(promptTokens !== undefined ? { promptTokens } : {}),
        ...(completionTokens !== undefined ? { completionTokens } : {}),
        ...(usage?.cachedTokens !== undefined ? { cachedTokens: usage.cachedTokens } : {}),
        ...(usage?.reasoningTokens !== undefined ? { reasoningTokens: usage.reasoningTokens } : {}),
        ...(usage?.finishReason ? { finishReason: usage.finishReason } : {}),
        ...(usage?.nativeFinishReason ? { nativeFinishReason: usage.nativeFinishReason } : {}),
        ...(usage?.provider ? { provider: usage.provider } : {}),
        ...(usage?.generationId ? { generationId: usage.generationId } : {}),
        ...(usage?.model ? { servedModel: usage.model } : {}),
      };
    },

    async embed({ model, texts, signal }) {
      const route = await candidateRoute(model, "embeddings");
      const result = await embedTexts({ route, texts, displayName: model.displayName, signal }, fetchFn);
      const reported = result.usage?.costUsd;
      return {
        vectors: result.vectors,
        tokenCount: result.tokenCount,
        cost: reported ?? estimateCost(model, result.tokenCount, 0),
        costFromProvider: reported !== undefined,
      };
    },

    async complete({ model, system, user, temperature, signal }) {
      const route = await routeFor(model);
      const result = await chatCompletion(
        {
          route,
          context: system,
          prompt: user,
          temperature,
          signal,
        },
        fetchFn,
      );
      return { text: result.text, tokenCount: result.tokenCount };
    },
  };
}

// ── Mock ───────────────────────────────────────────────────────────────

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
}

function fnv1a(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const MOCK_EMBEDDING_DIMENSIONS = 64;

/** Hashed word counts, so texts that share words point the same way, plus a little noise per model. */
export function mockVector(text: string, modelId: string): number[] {
  const vector = new Array<number>(MOCK_EMBEDDING_DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().split(/\s+/)) {
    const token = word.replace(/[^\p{L}\p{N}]/gu, "");
    if (token.length > 2) vector[fnv1a(token) % MOCK_EMBEDDING_DIMENSIONS] += 1;
  }
  const rng = seededRng(`${modelId}:${text}`);
  return vector.map((value) => value + (rng.next() * 0.3 - 0.15));
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

/** Share of `claim`'s words found in `evidence`. */
function overlap(claim: string, evidence: string): number {
  const want = words(claim);
  if (want.size === 0) return 0;
  const have = words(evidence);
  return [...want].filter((word) => have.has(word)).length / want.size;
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter(Boolean);
}

/** A valid judge reply to any of the judge's prompts, decided by word overlap. */
export function mockJudgeReply(system: string, user: string): string {
  if (system.includes("Extract atomic factual claims")) {
    // The mock's own "[Mock response from X]" tag is not a claim.
    return JSON.stringify({ claims: sentences(user.replace(/^\[Mock [^\]]*\]\s*/, "")).slice(0, 3) });
  }
  const payload = (() => {
    try {
      return JSON.parse(user) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  if (system.includes("addresses the question")) {
    const relevant = overlap(text(payload.question), text(payload.answer)) >= 0.3;
    return JSON.stringify({ relevant, reason: "mock judge" });
  }
  if (system.includes("each passage is relevant")) {
    const verdicts = list(payload.passages).map((passage, index) => ({
      passage: index,
      relevant: overlap(text(payload.question), text(passage)) >= 0.3,
      reason: "mock judge",
    }));
    return JSON.stringify({ verdicts });
  }
  if (system.includes("cited passages support it")) {
    const verdicts = list(payload.sentences).map((row) => {
      const item = (row ?? {}) as Record<string, unknown>;
      return { sentence: item.sentence, supported: overlap(text(item.sentence), list(item.cited_passages).join(" ")) >= 0.5, reason: "mock judge" };
    });
    return JSON.stringify({ verdicts });
  }
  if (system.includes("meets each criterion")) {
    const answer = text(payload.answer);
    const verdicts = list(payload.criteria).map((criterion) => ({
      criterion,
      met: seededRng(`${criterion}:${answer}`).next() < 0.7,
      reason: "mock judge",
    }));
    return JSON.stringify({ verdicts });
  }
  const evidence = text(payload.evidence);
  const verdicts = list(payload.claims).map((claim) => ({
    claim,
    supported: overlap(text(claim), evidence) >= 0.5,
    reason: "mock judge",
  }));
  return JSON.stringify({ verdicts });
}

function parsesAsJson(text: string): boolean {
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object";
  } catch {
    return false;
  }
}

/**
 * Answers from the case itself, keyed by run, case, model and repeat, so the same run always
 * answers the same way and different models score differently.
 */
export function createMockModelClient(runId: string): ModelClient {
  return {
    async turn({ record, model, runIndex, messages, signal }) {
      const rng = seededRng(`${runId}:${record.index}:${model.modelId}:${runIndex}`);
      const simulatedMs = 5 + Math.floor(rng.next() * 21);
      await sleep(simulatedMs, signal);
      const latencyMs = model.latencyP50Ms ? Math.round(model.latencyP50Ms * (0.8 + rng.next() * 0.4)) : simulatedMs;
      const promptTokens = Math.round(record.input.length / 4);
      const done = (text: string, toolCalls: ExpectedToolCall[] = [], isFinal = true): TurnResult => {
        const completionTokens = Math.max(1, Math.round(text.length / 4));
        return {
          text,
          toolCalls,
          toolCallIds: toolCalls.map((_, index) => `mock-call-${index}`),
          isFinal,
          latencyMs,
          tokenCount: promptTokens + completionTokens,
          cost: estimateCost(model, promptTokens, completionTokens),
          costFromProvider: false,
          promptTokens,
          completionTokens,
        };
      };

      const expected = record.expectedTools;
      if (expected.length > 0 && !messages.some((message) => message.role === "tool")) {
        const drop = expected.length > 1 && rng.next() < 0.15 ? Math.floor(rng.next() * expected.length) : -1;
        const calls = expected.flatMap((tool, index) => {
          if (index === drop) return [];
          const args = { ...tool.arguments };
          const [first] = Object.keys(args);
          if (first !== undefined && rng.next() < 0.1) args[first] = `${String(args[first])}-mutated`;
          return [{ toolName: tool.toolName, arguments: args }];
        });
        return done("", calls, false);
      }
      if (expected.length > 0) return done(`[Mock agent from ${model.displayName}] completed the task`);

      const schema = record.rawExpected.schema;
      if (record.kind === "structured_output" && schema && typeof schema === "object") {
        return done(JSON.stringify(structuredFixture(schema as Record<string, unknown>)));
      }
      // A Q&A case answers in prose: its reference answer, not the stored JSON expectation.
      const answer = record.kind === "rag" && record.reference ? record.reference : record.expectedOutput;
      if (answer === record.expectedOutput && parsesAsJson(answer)) {
        return done(rng.next() < 0.75 ? answer : "{}");
      }
      const tokens = answer.split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return done(`[Mock response from ${model.displayName}]`);
      const keep = Math.max(1, Math.floor(tokens.length * (0.65 + rng.next() * 0.35)));
      return done(`[Mock response from ${model.displayName}] ${tokens.slice(0, keep).join(" ")}`);
    },

    async embed({ model, texts, signal }) {
      await sleep(2, signal);
      const tokenCount = texts.reduce((sum, text) => sum + Math.max(1, Math.floor(text.length / 4)), 0);
      return {
        vectors: texts.map((text) => mockVector(text, model.modelId)),
        tokenCount,
        cost: estimateCost(model, tokenCount, 0),
        costFromProvider: false,
      };
    },

    async complete({ system, user, signal }) {
      await sleep(2, signal);
      const text = mockJudgeReply(system, user);
      return { text, tokenCount: Math.max(1, Math.round((system.length + user.length + text.length) / 4)) };
    },
  };
}
