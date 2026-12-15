import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";

/**
 * Rename benchmark status `pending` → `queued` for async job API alignment.
 */
export const migration005BenchmarkStatusQueued: Migration = {
  name: "benchmark-status-queued",
  version: 5,
  async up(db: Db): Promise<void> {
    const result = await db.collection("benchmarks").updateMany(
      { status: "pending" },
      { $set: { status: "queued", updatedAt: new Date() } },
    );
    if (result.modifiedCount > 0) {
      console.log(
        `  ✓ Renamed ${result.modifiedCount} benchmark(s) pending → queued`,
      );
    }
  },
};
