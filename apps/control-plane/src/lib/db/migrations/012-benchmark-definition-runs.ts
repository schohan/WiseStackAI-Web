import type { Db, ObjectId } from "mongodb";
import {
  BENCHMARKS_COLLECTION,
  type BenchmarkDocument,
} from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Split flat benchmarks into definition + run documents.
 * - Draft benchmarks become kind=definition.
 * - Completed/running/etc. benchmarks get a synthetic definition parent.
 */
export const migration012BenchmarkDefinitionRuns: Migration = {
  name: "benchmark-definition-runs",
  version: 12,
  async up(db: Db): Promise<void> {
    const col = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
    const legacy = await col.find({ kind: { $exists: false } }).toArray();

    if (legacy.length === 0) {
      console.log("  ✓ No legacy benchmarks to migrate");
      return;
    }

    let draftCount = 0;
    let splitCount = 0;

    for (const doc of legacy) {
      if (doc.status === "draft") {
        await col.updateOne(
          { _id: doc._id },
          {
            $set: {
              kind: "definition",
              updatedAt: new Date(),
            },
          },
        );
        draftCount += 1;
        continue;
      }

      const now = new Date();
      const definitionDoc: Omit<BenchmarkDocument, "_id"> = {
        organizationId: doc.organizationId,
        teamId: doc.teamId,
        kind: "definition",
        name: doc.name,
        description: doc.description,
        scenarioId: doc.scenarioId,
        presetId: doc.presetId,
        projectId: doc.projectId,
        requirements: doc.requirements,
        shortlistedModelIds: doc.shortlistedModelIds,
        datasetId: doc.datasetId,
        datasetVersion: doc.datasetVersion,
        modelIds: doc.modelIds,
        defaultConfig: doc.config,
        canonicalDataset: doc.canonicalDataset,
        approvedModel: doc.approvedModel,
        driftWatch: doc.driftWatch,
        status: "active",
        createdBy: doc.createdBy,
        createdAt: doc.createdAt,
        updatedAt: now,
      };

      const defResult = await col.insertOne(definitionDoc as BenchmarkDocument);
      const definitionId = defResult.insertedId as ObjectId;

      await col.updateOne(
        { _id: doc._id },
        {
          $set: {
            kind: "run",
            definitionId,
            runTrigger: doc.triggeredByDriftAlertId ? "drift" : "initial",
            updatedAt: now,
          },
          $unset: {
            approvedModel: "",
            driftWatch: "",
            canonicalDataset: "",
          },
        },
      );
      splitCount += 1;
    }

    console.log(
      `  ✓ Migrated ${draftCount} draft(s) to definitions, split ${splitCount} run(s) with parent definitions`,
    );
  },
};
