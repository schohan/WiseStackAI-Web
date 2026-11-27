import type { Db, ObjectId } from "mongodb";
import { PRESETS_COLLECTION } from "../../modules/presets/preset.schema.js";
import {
  EVALUATIONS_COLLECTION,
} from "../../features/evaluations/workflows/runs/evaluation.schema.js";
import { GOLDEN_DATASETS_COLLECTION } from "../../features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import type { Migration } from "../migration-runner.js";

const JOURNEY_UNSET = {
  scenarioId: "",
  shortlistedModelIds: "",
  lastEvaluationId: "",
  canonicalDataset: "",
  validatedSelection: "",
  driftWatch: "",
} as const;

/**
 * - Mark workspace presets (presetKind) and migrate journey state onto evaluations.
 * - Move champion selection from preset to evaluation.championSelection.
 * - Add dataset scope (team for existing rows).
 */
export const migration007WorkspaceEvalDatasetScope: Migration = {
  name: "workspace-eval-dataset-scope",
  version: 7,
  async up(db: Db): Promise<void> {
    const presets = db.collection(PRESETS_COLLECTION);
    const evaluations = db.collection(EVALUATIONS_COLLECTION);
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

    const workspaceMark = await presets.updateMany(
      {
        presetKind: { $exists: false },
        scenarioId: { $exists: true, $nin: [null, ""] },
      },
      { $set: { presetKind: "workspace", updatedAt: new Date() } },
    );
    if (workspaceMark.modifiedCount > 0) {
      console.log(
        `  ✓ Marked presetKind=workspace on ${workspaceMark.modifiedCount} preset(s)`,
      );
    }

    const profileMark = await presets.updateMany(
      { presetKind: { $exists: false } },
      { $set: { presetKind: "requirements_profile", updatedAt: new Date() } },
    );
    if (profileMark.modifiedCount > 0) {
      console.log(
        `  ✓ Marked presetKind=requirements_profile on ${profileMark.modifiedCount} preset(s)`,
      );
    }

    const workspacePresets = await presets
      .find({
        $or: [
          { presetKind: "workspace" },
          { scenarioId: { $exists: true, $nin: [null, ""] } },
        ],
      })
      .toArray();

    let migratedEvals = 0;
    for (const preset of workspacePresets) {
      const presetId = preset._id as ObjectId;
      const presetUpdates: Record<string, unknown> = { updatedAt: new Date() };

      const evals = await evaluations
        .find({ presetId })
        .sort({ updatedAt: -1 })
        .toArray();

      const lastEvalId = preset.lastEvaluationId as string | undefined;
      let target = evals[0] ?? null;
      if (lastEvalId) {
        const match = evals.find((e) => String(e._id) === lastEvalId);
        if (match) target = match;
      }

      const journeyPatch: Record<string, unknown> = {};
      if (preset.scenarioId && typeof preset.scenarioId === "string") {
        journeyPatch.scenarioId = preset.scenarioId;
      }
      if (Array.isArray(preset.shortlistedModelIds)) {
        journeyPatch.shortlistedModelIds = preset.shortlistedModelIds.map(String);
      }
      if (preset.canonicalDataset) {
        journeyPatch.canonicalDataset = preset.canonicalDataset;
      }
      if (preset.driftWatch) {
        journeyPatch.driftWatch = preset.driftWatch;
      }
      if (preset.validatedSelection) {
        const vs = preset.validatedSelection as Record<string, unknown>;
        journeyPatch.championSelection = {
          modelId: String(vs.modelId),
          tier: vs.tier,
          acceptedAt: vs.acceptedAt ?? new Date(),
          acceptedBy: vs.acceptedBy,
        };
      }

      if (target && Object.keys(journeyPatch).length > 0) {
        await evaluations.updateOne(
          { _id: target._id },
          {
            $set: {
              ...journeyPatch,
              updatedAt: new Date(),
            },
          },
        );
        migratedEvals++;
      } else if (Object.keys(journeyPatch).length > 0 && preset.scenarioId) {
        const now = new Date();
        await evaluations.insertOne({
          organizationId: preset.organizationId,
          teamId: preset.teamId ?? preset.organizationId,
          presetId,
          name: `${preset.name} — initial evaluation`,
          scenarioId: preset.scenarioId,
          shortlistedModelIds: journeyPatch.shortlistedModelIds,
          canonicalDataset: journeyPatch.canonicalDataset,
          championSelection: journeyPatch.championSelection,
          driftWatch: journeyPatch.driftWatch,
          modelIds: [],
          status: "draft",
          createdBy: preset.createdBy,
          createdAt: now,
          updatedAt: now,
        });
        migratedEvals++;
      }

      await presets.updateOne(
        { _id: presetId },
        {
          $unset: { ...JOURNEY_UNSET },
          $set: { presetKind: "workspace", ...presetUpdates },
        },
      );
    }
    if (migratedEvals > 0) {
      console.log(`  ✓ Migrated journey state for ${migratedEvals} workspace(s)`);
    }

    const championFromAccepted = await evaluations
      .find({ acceptedForPresetId: { $exists: true } })
      .toArray();
    for (const ev of championFromAccepted) {
      if (ev.championSelection) continue;
      const tier = ev.recommendations?.selectedTier;
      const rec = ev.recommendations?.recommendations?.find(
        (r: { tier: string }) => r.tier === tier,
      );
      if (tier && rec) {
        await evaluations.updateOne(
          { _id: ev._id },
          {
            $set: {
              championSelection: {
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

    const unsetAccepted = await evaluations.updateMany(
      { acceptedForPresetId: { $exists: true } },
      { $unset: { acceptedForPresetId: "" }, $set: { updatedAt: new Date() } },
    );
    if (unsetAccepted.modifiedCount > 0) {
      console.log(
        `  ✓ Removed acceptedForPresetId from ${unsetAccepted.modifiedCount} evaluation(s)`,
      );
    }
  },
};
