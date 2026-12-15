import type { Db, ObjectId } from "mongodb";
import { PROJECTS_COLLECTION } from "../../modules/projects/project.schema.js";
import {
  BENCHMARKS_COLLECTION,
} from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import { GOLDEN_DATASETS_COLLECTION } from "../../features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import type { Migration } from "../migration-runner.js";

const JOURNEY_UNSET = {
  scenarioId: "",
  shortlistedModelIds: "",
  lastBenchmarkId: "",
  canonicalDataset: "",
  validatedSelection: "",
  driftWatch: "",
} as const;

/**
 * - Mark project projects (projectKind) and migrate journey state onto benchmarks.
 * - Move approved model selection from project to benchmark.approved model.
 * - Add dataset scope (team for existing rows).
 */
export const migration007ProjectEvalDatasetScope: Migration = {
  name: "project-eval-dataset-scope",
  version: 7,
  async up(db: Db): Promise<void> {
    const projects = db.collection(PROJECTS_COLLECTION);
    const benchmarks = db.collection(BENCHMARKS_COLLECTION);
    const datasets = db.collection(GOLDEN_DATASETS_COLLECTION);

    const datasetScopeResult = await datasets.updateMany(
      { scope: { $exists: false } },
      { $set: { scope: "team", updatedAt: new Date() } },
    );
    if (datasetScopeResult.modifiedCount > 0) {
      console.log(
        `  ✓ Set scope=team on ${datasetScopeResult.modifiedCount} dataset(s)`,
      );
    }

    const projectMark = await projects.updateMany(
      {
        projectKind: { $exists: false },
        scenarioId: { $exists: true, $nin: [null, ""] },
      },
      { $set: { projectKind: "project", updatedAt: new Date() } },
    );
    if (projectMark.modifiedCount > 0) {
      console.log(
        `  ✓ Marked projectKind=project on ${projectMark.modifiedCount} project(s)`,
      );
    }

    const profileMark = await projects.updateMany(
      { projectKind: { $exists: false } },
      { $set: { projectKind: "requirements_profile", updatedAt: new Date() } },
    );
    if (profileMark.modifiedCount > 0) {
      console.log(
        `  ✓ Marked projectKind=requirements_profile on ${profileMark.modifiedCount} project(s)`,
      );
    }

    const projectProjects = await projects
      .find({
        $or: [
          { projectKind: "project" },
          { scenarioId: { $exists: true, $nin: [null, ""] } },
        ],
      })
      .toArray();

    let migratedEvals = 0;
    for (const project of projectProjects) {
      const projectId = project._id as ObjectId;
      const projectUpdates: Record<string, unknown> = { updatedAt: new Date() };

      const evals = await benchmarks
        .find({ projectId })
        .sort({ updatedAt: -1 })
        .toArray();

      const lastEvalId = project.lastBenchmarkId as string | undefined;
      let target = evals[0] ?? null;
      if (lastEvalId) {
        const match = evals.find((e) => String(e._id) === lastEvalId);
        if (match) target = match;
      }

      const journeyPatch: Record<string, unknown> = {};
      if (project.scenarioId && typeof project.scenarioId === "string") {
        journeyPatch.scenarioId = project.scenarioId;
      }
      if (Array.isArray(project.shortlistedModelIds)) {
        journeyPatch.shortlistedModelIds = project.shortlistedModelIds.map(String);
      }
      if (project.canonicalDataset) {
        journeyPatch.canonicalDataset = project.canonicalDataset;
      }
      if (project.driftWatch) {
        journeyPatch.driftWatch = project.driftWatch;
      }
      if (project.validatedSelection) {
        const vs = project.validatedSelection as Record<string, unknown>;
        journeyPatch.approvedModel = {
          modelId: String(vs.modelId),
          tier: vs.tier,
          acceptedAt: vs.acceptedAt ?? new Date(),
          acceptedBy: vs.acceptedBy,
        };
      }

      if (target && Object.keys(journeyPatch).length > 0) {
        await benchmarks.updateOne(
          { _id: target._id },
          {
            $set: {
              ...journeyPatch,
              updatedAt: new Date(),
            },
          },
        );
        migratedEvals++;
      } else if (Object.keys(journeyPatch).length > 0 && project.scenarioId) {
        const now = new Date();
        await benchmarks.insertOne({
          organizationId: project.organizationId,
          teamId: project.teamId ?? project.organizationId,
          projectId,
          name: `${project.name} — initial benchmark`,
          scenarioId: project.scenarioId,
          shortlistedModelIds: journeyPatch.shortlistedModelIds,
          canonicalDataset: journeyPatch.canonicalDataset,
          approvedModel: journeyPatch.approvedModel,
          driftWatch: journeyPatch.driftWatch,
          modelIds: [],
          status: "draft",
          createdBy: project.createdBy,
          createdAt: now,
          updatedAt: now,
        });
        migratedEvals++;
      }

      await projects.updateOne(
        { _id: projectId },
        {
          $unset: { ...JOURNEY_UNSET },
          $set: { projectKind: "project", ...projectUpdates },
        },
      );
    }
    if (migratedEvals > 0) {
      console.log(`  ✓ Migrated journey state for ${migratedEvals} project(s)`);
    }

    const approvedModelFromAccepted = await benchmarks
      .find({ acceptedForProjectId: { $exists: true } })
      .toArray();
    for (const ev of approvedModelFromAccepted) {
      if (ev.approvedModel) continue;
      const tier = ev.recommendations?.selectedTier;
      const rec = ev.recommendations?.recommendations?.find(
        (r: { tier: string }) => r.tier === tier,
      );
      if (tier && rec) {
        await benchmarks.updateOne(
          { _id: ev._id },
          {
            $set: {
              approvedModel: {
                modelId: String(rec.modelId),
                tier,
                acceptedAt: ev.recommendations?.selectedAt ?? new Date(),
                acceptedBy: ev.recommendations?.selectedBy ?? ev.createdBy,
              },
              updatedAt: new Date(),
            },
          },
        );
      }
    }

    const unsetAccepted = await benchmarks.updateMany(
      { acceptedForProjectId: { $exists: true } },
      { $unset: { acceptedForProjectId: "" }, $set: { updatedAt: new Date() } },
    );
    if (unsetAccepted.modifiedCount > 0) {
      console.log(
        `  ✓ Removed acceptedForProjectId from ${unsetAccepted.modifiedCount} benchmark(s)`,
      );
    }
  },
};
