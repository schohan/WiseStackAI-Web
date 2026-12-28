import type { Db } from "mongodb";
import { quickCompareJobHandler } from "../../features/quick-compare/workflows/quick-compare/quick-compare-job";
import { QUICK_COMPARE_JOB } from "../../features/quick-compare/workflows/quick-compare/quick-compare-job.schema";
import { goldenSynthesisJobHandler } from "../../features/golden-synthesis/workflows/synthesis/synthesis-job";
import { GOLDEN_SYNTHESIS_JOB } from "../../features/golden-synthesis/workflows/synthesis/synthesis-job.schema";
import { benchmarkRunJobHandler } from "../../features/benchmarks/workflows/runs/benchmark-job";
import { BENCHMARK_RUN_JOB } from "../../features/benchmarks/workflows/runs/benchmark-job.schema";
import { quickPromptJobHandler } from "../quick-prompt/quick-prompt-job";
import { QUICK_PROMPT_JOB } from "../quick-prompt/quick-prompt-job.schema";
import { registryRefreshJobHandler } from "../../features/model-ingestion/workflows/job-management/registry-refresh-job";
import { REGISTRY_REFRESH_JOB } from "../../features/model-ingestion/workflows/job-management/registry-refresh-job.schema";
import { promptCheckJobHandler } from "../../features/drift/workflows/prompt-check/prompt-check-job";
import { DRIFT_PROMPT_CHECK_JOB } from "../../features/drift/workflows/prompt-check/prompt-watch.schema";
import { autoTopOffJobHandler } from "../../features/billing/workflows/accounts/auto-top-off-job";
import { AUTO_TOP_OFF_JOB } from "../../features/billing/workflows/accounts/auto-top-off-queue";
import type { JobHandler } from "./job-worker";

/**
 * Every job type a worker can run, keyed by `JobDocument.type`.
 */
export function createJobHandlers(db: Db): Map<string, JobHandler> {
  return new Map<string, JobHandler>([
    [QUICK_COMPARE_JOB, quickCompareJobHandler(db)],
    [QUICK_PROMPT_JOB, quickPromptJobHandler(db)],
    [GOLDEN_SYNTHESIS_JOB, goldenSynthesisJobHandler(db)],
    [BENCHMARK_RUN_JOB, benchmarkRunJobHandler(db)],
    [REGISTRY_REFRESH_JOB, registryRefreshJobHandler(db)],
    [DRIFT_PROMPT_CHECK_JOB, promptCheckJobHandler(db)],
    [AUTO_TOP_OFF_JOB, autoTopOffJobHandler(db)],
  ]);
}
