/**
 * The run settings a person can change, and what each may be. The setup form checks them as they
 * are typed and the API refuses them, so a run never starts with a setting no provider accepts.
 */
import type { BenchmarkConfig } from "./benchmark.schema";

export type RunControls = Omit<BenchmarkConfig, "metrics" | "judge">;

/** Cases a run works on at once, at most. The runtime never goes above it. */
export const MAX_CONCURRENCY = 8;

const RULES = {
  runsPerSample: { label: "Answers per case", min: 1, max: 10, whole: true },
  temperature: { label: "Temperature", min: 0, max: 2, whole: false },
  seed: { label: "Seed", min: 0, max: 2_147_483_647, whole: true },
  maxReplyTokens: { label: "Longest answer", min: 1, max: 1_000_000, whole: true },
  concurrency: { label: "Cases at once", min: 1, max: MAX_CONCURRENCY, whole: true },
  timeoutSeconds: { label: "Wait for an answer", min: 1, max: 3600, whole: true },
  maxRetries: { label: "Retries", min: 0, max: 10, whole: true },
  maxCostUsd: { label: "Cost per answer", min: 0.0001, max: 1_000_000, whole: false },
  maxTokens: { label: "Tokens per answer", min: 1, max: 100_000_000, whole: true },
} as const;

export type RunControlId = keyof typeof RULES;
export const RUN_CONTROL_IDS = Object.keys(RULES) as RunControlId[];

export function runControlLabel(id: RunControlId): string {
  return RULES[id].label;
}

/** Why a value can't be used, or null. An absent value keeps the default. */
export function runControlProblem(id: RunControlId, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const { label, min, max, whole } = RULES[id];
  const range =
    id === "maxCostUsd" ? "an amount above 0"
    : id === "maxTokens" || id === "maxReplyTokens" || id === "seed" ? `a whole number, ${min} or more`
    : `${whole ? "a whole number" : "a number"} from ${min} to ${max}`;
  const ok = typeof value === "number" && Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value));
  return ok ? null : `${label} must be ${range}.`;
}

/** The settings as the form shows them, by id. */
export function readRunControls(config: Partial<RunControls>): Partial<Record<RunControlId, unknown>> {
  return {
    runsPerSample: config.runsPerSample,
    temperature: config.temperature,
    seed: config.seed,
    maxReplyTokens: config.parameters?.max_tokens,
    concurrency: config.concurrency,
    timeoutSeconds: config.timeoutSeconds,
    maxRetries: config.maxRetries,
    maxCostUsd: config.budget?.maxCostUsd,
    maxTokens: config.budget?.maxTokens,
  };
}

/** The config with one setting changed; undefined clears it. */
export function withRunControl<C extends Partial<RunControls>>(config: C, id: RunControlId, value: number | undefined): C {
  if (id === "runsPerSample") return { ...config, runsPerSample: value ?? 1 };
  if (id === "maxCostUsd" || id === "maxTokens") return { ...config, budget: { ...config.budget, [id]: value } };
  if (id === "maxReplyTokens") {
    const { max_tokens: _previous, ...rest } = config.parameters ?? {};
    return { ...config, parameters: value === undefined ? rest : { ...rest, max_tokens: value } };
  }
  return { ...config, [id]: value };
}

/**
 * The first setting the API refuses, or null. Benchmarks saved when the form allowed more cases at
 * once still run: the runtime lowers that one.
 */
export function refusedRunControl(config: Partial<RunControls>): string | null {
  const values = readRunControls(config);
  for (const id of RUN_CONTROL_IDS) {
    if (id === "concurrency" && typeof values[id] === "number" && values[id] > MAX_CONCURRENCY) continue;
    const problem = runControlProblem(id, values[id]);
    if (problem) return problem;
  }
  return null;
}
