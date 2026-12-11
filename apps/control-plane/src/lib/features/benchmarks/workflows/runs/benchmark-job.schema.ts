/** Job type for a benchmark run in the job queue. */
export const BENCHMARK_RUN_JOB = "benchmark_run";

/** At most one active job per benchmark run. */
export function benchmarkRunActiveKey(benchmarkId: string): string {
  return `${BENCHMARK_RUN_JOB}:${benchmarkId}`;
}

/**
 * What a worker needs to run a benchmark. Everything else (cases, models, prompt, judge) is
 * read from the benchmark when the job starts; provider keys are resolved per call.
 */
export interface BenchmarkRunJobPayload {
  organizationId: string;
  benchmarkId: string;
  /** Answer with the deterministic mock model (INFERENCE_MODE=mock when queued). */
  mock: boolean;
}
