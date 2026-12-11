import { ObjectId, type Db } from "mongodb";
import type { FetchLike } from "../../../../modules/inference/chat-completion";
import type { JobHandler } from "../../../../modules/job-queue/job-worker";
import { runBenchmark } from "../runtime/benchmark-runtime";
import { createLiveModelClient, createMockModelClient, inferenceControls } from "../runtime/model-client";
import { UnitCheckpointRepository } from "../runtime/unit-checkpoints";
import { CaseFileService } from "../../../golden-datasets/workflows/case-files/case-files";
import { benchmarkTrace } from "./benchmark-trace";
import type { BenchmarkRunJobPayload } from "./benchmark-job.schema";
import { BenchmarkService } from "./benchmark.service";

/** Progress is written at most this often, and always for the last unit. */
const PROGRESS_INTERVAL_MS = 1_000;

/** Runs one benchmark and records its results, or its failure, on the benchmark. */
export function benchmarkRunJobHandler(db: Db, fetchFn?: FetchLike): JobHandler<BenchmarkRunJobPayload> {
  const service = (payload: BenchmarkRunJobPayload) => new BenchmarkService(db, new ObjectId(payload.organizationId));

  return {
    async run({ job, payload, signal }) {
      const benchmarks = service(payload);
      const benchmarkId = new ObjectId(payload.benchmarkId);
      const input = await benchmarks.buildRunInput(benchmarkId);
      // Cancelled, or already finished by an earlier attempt.
      if (!input) return;
      const log = benchmarkTrace("job.run", { orgId: payload.organizationId, benchmarkId: payload.benchmarkId, jobId: payload.benchmarkId });
      log.info({ mock: payload.mock, models: input.models.length, cases: input.samples.length }, "benchmark started");

      const files = new CaseFileService(db, new ObjectId(payload.organizationId));
      let lastWrite = 0;
      const outcome = await runBenchmark(input, {
        client: payload.mock
          ? createMockModelClient(input.runId)
          : createLiveModelClient(db, inferenceControls(input.inferenceSettings), fetchFn),
        checkpoints: new UnitCheckpointRepository(db, job._id),
        readFile: async (fileId) => (await files.read(fileId))?.data ?? null,
        signal,
        onProgress: async (completed, total) => {
          const now = Date.now();
          if (completed < total && now - lastWrite < PROGRESS_INTERVAL_MS) return;
          lastWrite = now;
          await benchmarks.recordRunProgress(benchmarkId, completed, total);
        },
      });
      // Failing here hands the detail to onEnd, which records it on the benchmark.
      if (outcome.status === "failed") throw new Error(outcome.error);
      await benchmarks.recordRunResults(benchmarkId, outcome.rows, outcome.trace);
      await UnitCheckpointRepository.deleteForJob(db, job._id);
      log.info({ units: outcome.totalUnits, failedUnits: outcome.failedUnits }, "benchmark finished");
    },

    async onEnd(job, outcome, error) {
      const benchmarkId = new ObjectId(job.payload.benchmarkId);
      if (outcome === "cancelled") await service(job.payload).recordRunCancelled(benchmarkId);
      else await service(job.payload).recordRunFailure(benchmarkId, error);
      await UnitCheckpointRepository.deleteForJob(db, job._id);
    },
  };
}
