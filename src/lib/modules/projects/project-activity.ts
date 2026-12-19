import type { Db, ObjectId } from "mongodb";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../features/benchmarks/workflows/runs/benchmark.schema";
import { DRIFT_PROMPT_WATCHES_COLLECTION, type PromptWatchDocument } from "../../features/drift/workflows/prompt-check/prompt-watch.schema";
import { GOLDEN_DATASETS_COLLECTION } from "../../features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { QUICK_COMPARES_COLLECTION } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema";
import { PROMPT_TEMPLATES_COLLECTION } from "../prompts/prompt.schema";
import { PROJECTS_COLLECTION, type ProjectDocument } from "./project.schema";

/** What runs on its own in a project, so archiving can pause it and deleting can refuse until it stops. */
export interface ProjectActivity {
  /** Paid answer checks on model choices. */
  answerChecks: number;
  newModelWatches: number;
  /** Watches on approved models. A run and its benchmark share one. */
  approvedWatches: number;
  activeRuns: { benchmarkId: string; name: string }[];
}

/** What can no longer be opened once the project is deleted. The records themselves stay stored. */
export interface ProjectContents {
  comparisons: number;
  benchmarks: number;
  datasets: number;
  prompts: number;
}

/** Projects whose scheduled work must not run: archived ones, and ones that no longer exist. */
export async function pausedProjectIds(
  db: Db,
  orgId: ObjectId,
  projectIds: readonly (ObjectId | null | undefined)[],
): Promise<Set<string>> {
  const ids = new Map(projectIds.flatMap((id) => (id ? [[id.toString(), id] as const] : [])));
  if (ids.size === 0) return new Set();
  const active = await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .find(
      { _id: { $in: [...ids.values()] }, organizationId: orgId, status: { $ne: "archived" } },
      { projection: { _id: 1 } },
    )
    .toArray();
  for (const project of active) ids.delete(project._id.toString());
  return new Set(ids.keys());
}

export async function projectActivity(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<ProjectActivity> {
  const scope = { organizationId: orgId, projectId };
  const benchmarks = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
  const [choices, approved, running, queued] = await Promise.all([
    db.collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION)
      .find({ ...scope, $or: [{ enabled: true }, { "newModels.enabled": true }] }, { projection: { enabled: 1, newModels: 1 } })
      .toArray(),
    // The scan leaves archived benchmarks alone, and Watches doesn't list them.
    benchmarks.find({ ...scope, "driftWatch.enabled": true, status: { $ne: "archived" } }, { projection: { definitionId: 1 } }).toArray(),
    benchmarks.find({ ...scope, status: "running" }, { projection: { name: 1, definitionId: 1 } }).toArray(),
    benchmarks.find({ ...scope, status: "queued" }, { projection: { name: 1, definitionId: 1 } }).toArray(),
  ]);
  return {
    answerChecks: choices.filter((watch) => watch.enabled).length,
    newModelWatches: choices.filter((watch) => watch.newModels?.enabled).length,
    approvedWatches: new Set(approved.map((record) => (record.definitionId ?? record._id).toString())).size,
    activeRuns: [...running, ...queued].map((run) => ({ benchmarkId: (run.definitionId ?? run._id).toString(), name: run.name })),
  };
}

export async function projectContents(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<ProjectContents> {
  const scope = { organizationId: orgId, projectId };
  const [comparisons, benchmarks, datasets, prompts] = await Promise.all([
    db.collection(QUICK_COMPARES_COLLECTION).countDocuments(scope),
    db.collection(BENCHMARKS_COLLECTION).countDocuments({ ...scope, kind: { $ne: "run" } }),
    db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments(scope),
    db.collection(PROMPT_TEMPLATES_COLLECTION).countDocuments(scope),
  ]);
  return { comparisons, benchmarks, datasets, prompts };
}
