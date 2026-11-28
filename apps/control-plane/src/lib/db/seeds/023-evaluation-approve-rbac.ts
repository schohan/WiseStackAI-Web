import { seed016RbacSync } from "./016-rbac-sync.js";
import type { Seed } from "./001-rbac.js";

/** Adds `evaluation.approve` (and any other new schema permissions) to existing databases. Additive and idempotent. */
export const seed023EvaluationApproveRbac: Seed = {
  name: "evaluation-approve-rbac",
  version: 23,
  run: (db) => seed016RbacSync.run(db),
};
