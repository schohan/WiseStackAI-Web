import { seed016RbacSync } from "./016-rbac-sync.js";
import type { Seed } from "./001-rbac.js";

/** Adds `benchmark.approve` (and any other new schema permissions) to existing databases. Additive and idempotent. */
export const seed023BenchmarkApproveRbac: Seed = {
  name: "benchmark-approve-rbac",
  version: 23,
  run: (db) => seed016RbacSync.run(db),
};
