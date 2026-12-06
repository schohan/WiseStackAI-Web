import type { Db, ObjectId } from "mongodb";
import { BENCHMARKS_COLLECTION } from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import { PROJECTS_COLLECTION } from "../../modules/projects/project.schema.js";
import type { Migration } from "../migration-runner.js";

/**
 * Benchmarks choose their own prompt. Runs used to send the project's pinned prompt, so each
 * existing benchmark that hasn't chosen one gets that pin, and keeps sending what it sent before.
 * The pin stays on the project as its default for new benchmarks.
 */
export const migration041BenchmarkPromptChoice: Migration = {
  name: "benchmark-prompt-choice",
  version: 41,
  async up(db: Db): Promise<void> {
    const projects = await db
      .collection<{ _id: ObjectId; pinnedPrompt?: { templateId: ObjectId; version: number } }>(PROJECTS_COLLECTION)
      .find({ pinnedPrompt: { $exists: true } }, { projection: { pinnedPrompt: 1 } })
      .toArray();
    for (const project of projects) {
      if (!project.pinnedPrompt) continue;
      await db.collection(BENCHMARKS_COLLECTION).updateMany(
        {
          projectId: project._id,
          kind: { $nin: ["run", "decision"] },
          status: { $ne: "archived" },
          promptChoice: { $exists: false },
        },
        {
          $set: {
            promptChoice: { templateId: project.pinnedPrompt.templateId.toString(), version: project.pinnedPrompt.version },
            updatedAt: new Date(),
          },
        },
      );
    }
  },
};
