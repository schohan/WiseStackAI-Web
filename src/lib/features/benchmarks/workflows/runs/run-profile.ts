import type { BenchmarkConfig } from "./benchmark.schema";

/** Cases a "Quick check" runs: the first N of the dataset version, so result indexes stay aligned. */
export const QUICK_CHECK_CASES = 20;

export type BenchmarkRunProfile = "balanced" | "consistency" | "custom";

export const RUN_PROFILES: ReadonlyArray<{
  id: Exclude<BenchmarkRunProfile, "custom">;
  label: string;
  detail: string;
  /** Answers per case. */
  runs: number;
}> = [
  { id: "balanced", label: "One answer", detail: "At each provider's default temperature.", runs: 1 },
  { id: "consistency", label: "Three answers", detail: "At temperature 0, to see how steady each model is.", runs: 3 },
];

type RunControls = Omit<BenchmarkConfig, "metrics" | "judge">;

/**
 * The run controls a profile sets: repetitions and temperature. Everything else the person set
 * (seed, limits, parameters, run size) is kept.
 */
export function applyRunProfile(
  profile: Exclude<BenchmarkRunProfile, "custom">,
  current: RunControls,
): RunControls {
  const { temperature: _temperature, ...rest } = current;
  return profile === "consistency"
    ? { ...rest, runsPerSample: 3, temperature: 0, runProfile: profile }
    : { ...rest, runsPerSample: 1, runProfile: profile };
}

/** The profile whose settings match `config`, or "custom" when repetitions or temperature were changed by hand. */
export function detectRunProfile(config: RunControls): BenchmarkRunProfile {
  const runs = config.runsPerSample || 1;
  if (runs === 3 && config.temperature === 0) return "consistency";
  if (runs === 1 && config.temperature === undefined) return "balanced";
  return "custom";
}

/** Valid limit, or undefined for "all cases". */
export function normalizeCaseLimit(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) return undefined;
  return value;
}

/** The cases a run sends: the first `caseLimit`, or all of them. */
export function limitCases<T>(samples: T[], caseLimit?: number): T[] {
  const limit = normalizeCaseLimit(caseLimit);
  return limit && limit < samples.length ? samples.slice(0, limit) : samples;
}

/** Number of cases a run sends, for estimates. */
export function casesToRun(sampleCount: number, caseLimit?: number): number {
  const limit = normalizeCaseLimit(caseLimit);
  return limit ? Math.min(limit, sampleCount) : sampleCount;
}

export function readRunProfile(value: unknown): BenchmarkRunProfile | undefined {
  return value === "balanced" || value === "consistency" || value === "custom" ? value : undefined;
}
