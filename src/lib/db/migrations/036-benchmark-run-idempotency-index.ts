import type { Db } from "mongodb";
import { BENCHMARKS_COLLECTION } from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import type { Migration } from "../migration-runner.js";

const OLD_INDEX = "benchmarkRun_definition_idempotency_unique";
export const BENCHMARK_RUN_IDEMPOTENCY_INDEX = "benchmarkRun_idempotency_unique";

/**
 * Migration 032 made { organizationId, definitionId, idempotencyKey } unique and "sparse". Sparse
 * has no effect on a compound index whose fields include one every document has
 * (organizationId), so every benchmark without both a definitionId and an idempotencyKey
 * (every definition, draft and decision record) counted as a duplicate of the others: an
 * organisation could hold only one. Only runs started with an idempotency key need to be unique.
 */
export const migration036BenchmarkRunIdempotencyIndex: Migration = {
  name: "benchmark-run-idempotency-index",
  version: 36,
  async up(db: Db): Promise<void> {
    const benchmarks = db.collection(BENCHMARKS_COLLECTION);
    const existing = await benchmarks.indexes().catch(() => []);
    if (existing.some((index) => index.name === OLD_INDEX)) await benchmarks.dropIndex(OLD_INDEX);
    await benchmarks.createIndex(
      { organizationId: 1, definitionId: 1, idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
        name: BENCHMARK_RUN_IDEMPOTENCY_INDEX,
      },
    );
  },
};
