import type { Db, ObjectId } from "mongodb";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../../benchmarks/workflows/runs/benchmark.schema";
import type { DatasetUse } from "./golden-dataset.schema";

type UseRow = Pick<
  BenchmarkDocument,
  "_id" | "name" | "kind" | "status" | "definitionId" | "datasetVersion"
>;

/**
 * Benchmarks that use a dataset. A run counts for its benchmark, because its results are read
 * against the dataset's cases even after the benchmark moves to another dataset.
 */
export async function datasetUsage(db: Db, orgId: ObjectId, datasetId: ObjectId): Promise<DatasetUse[]> {
  const benchmarks = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
  const rows = await benchmarks
    .find({ organizationId: orgId, datasetId })
    .project<UseRow>({ name: 1, kind: 1, status: 1, definitionId: 1, datasetVersion: 1 })
    .sort({ createdAt: -1 })
    .toArray();
  const current = rows.filter((row) => row.kind !== "run");
  const listed = new Set(current.map((row) => row._id.toString()));

  const past = new Map<string, { definitionId?: ObjectId; name: string; version: number }>();
  for (const run of rows) {
    if (run.kind !== "run") continue;
    const key = run.definitionId?.toString() ?? run._id.toString();
    if (listed.has(key)) continue;
    const version = Math.max(past.get(key)?.version ?? 0, run.datasetVersion ?? 1);
    past.set(key, { definitionId: run.definitionId, name: run.name, version });
  }
  const parents = past.size
    ? await benchmarks
        .find({
          organizationId: orgId,
          _id: { $in: [...past.values()].flatMap((run) => run.definitionId ?? []) },
        })
        .project<Pick<BenchmarkDocument, "_id" | "name" | "status">>({ name: 1, status: 1 })
        .toArray()
    : [];
  const parentById = new Map(parents.map((parent) => [parent._id.toString(), parent]));

  return [
    ...current.map((row) => ({
      id: row._id.toString(),
      name: row.name?.trim() || "Untitled benchmark",
      version: row.datasetVersion ?? 1,
      archived: row.status === "archived",
      pastOnly: false,
    })),
    ...[...past].map(([key, run]) => {
      const parent = parentById.get(key);
      return {
        id: parent ? key : null,
        name: (parent?.name ?? run.name)?.trim() || "Untitled benchmark",
        version: run.version,
        archived: parent?.status === "archived",
        pastOnly: true,
      };
    }),
  ];
}

/** Live (not archived) benchmarks set to each dataset, by dataset id. */
export async function datasetUseCounts(db: Db, orgId: ObjectId, datasetIds: ObjectId[]): Promise<Map<string, number>> {
  if (datasetIds.length === 0) return new Map();
  const rows = await db
    .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
    .aggregate<{ _id: ObjectId; count: number }>([
      {
        $match: {
          organizationId: orgId,
          datasetId: { $in: datasetIds },
          kind: { $ne: "run" },
          status: { $ne: "archived" },
        },
      },
      { $group: { _id: "$datasetId", count: { $sum: 1 } } },
    ])
    .toArray();
  return new Map(rows.map((row) => [row._id.toString(), row.count]));
}

/** True when a run has used this version, or is using it now. */
export async function versionHasRuns(db: Db, orgId: ObjectId, datasetId: ObjectId, version: number): Promise<boolean> {
  const run = await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOne(
    {
      organizationId: orgId,
      datasetId,
      datasetVersion: version,
      status: { $in: ["queued", "running", "completed"] },
    },
    { projection: { _id: 1 } },
  );
  return run !== null;
}
