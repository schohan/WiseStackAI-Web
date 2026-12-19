import type { Db, ObjectId } from "mongodb";
import { GOLDEN_DATASET_VERSIONS_COLLECTION } from "../../features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import type { Migration } from "../migration-runner.js";

export const DATASET_VERSION_INDEX = "datasetVersion_unique";

/**
 * One document per dataset version number. Before this, two saves at the same moment could both
 * store "v2", and a run looks its cases up by number. Existing duplicates are never removed here:
 * only a person can tell which cases are the right ones, so the migration stops and names them.
 */
export const migration048DatasetVersionNumbers: Migration = {
  name: "dataset-version-numbers",
  version: 48,
  async up(db: Db): Promise<void> {
    const versions = db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION);
    const duplicates = await versions
      .aggregate<{ _id: { datasetId: ObjectId; version: number } }>([
        { $group: { _id: { datasetId: "$datasetId", version: "$version" }, count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 20 },
      ])
      .toArray();
    if (duplicates.length > 0) {
      const list = duplicates.map((row) => `${row._id.datasetId} v${row._id.version}`).join(", ");
      throw new Error(
        `Some dataset versions are stored twice: ${list}. See "Two versions with one number" in docs/runbooks/07-datasets-and-drafting.md, then run the migration again.`,
      );
    }
    await versions.createIndex({ datasetId: 1, version: 1 }, { unique: true, name: DATASET_VERSION_INDEX });
  },
};
