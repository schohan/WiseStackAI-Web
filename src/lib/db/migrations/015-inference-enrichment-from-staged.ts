import type { Db } from "mongodb";
import {
  INFERENCE_MODELS_COLLECTION,
  normalizeRegistrySlug,
  openRouterSlugTail,
} from "../../features/model-registry/workflows/catalog/inference-model.schema.js";
import { unwrapInferenceDocument } from "../../features/model-registry/workflows/catalog/inference-registry.service.js";
import type { ModelDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import type { Migration } from "../migration-runner.js";

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function stableJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function catalogSlugKeys(m: ModelDocument): string[] {
  const keys = new Set<string>();
  for (const raw of [m.modelSlug, m.artificialAnalysis?.modelSlug, m.identifier]) {
    if (!raw?.trim()) continue;
    const slug = raw.trim();
    keys.add(slug);
    keys.add(normalizeRegistrySlug(slug));
    const tail = openRouterSlugTail(slug.includes("/") ? slug : `x/${slug}`);
    if (tail) {
      keys.add(tail);
      keys.add(normalizeRegistrySlug(tail));
    }
  }
  return [...keys];
}

function buildStagedLookup(stagedModels: ModelDocument[]): {
  byId: Map<string, ModelDocument>;
  bySlug: Map<string, ModelDocument>;
} {
  const byId = new Map<string, ModelDocument>();
  const bySlug = new Map<string, ModelDocument>();

  for (const staged of stagedModels) {
    byId.set(staged._id.toString(), staged);
    for (const key of catalogSlugKeys(staged)) {
      if (!bySlug.has(key)) bySlug.set(key, staged);
    }
  }

  return { byId, bySlug };
}

function resolveStagedForInference(
  root: Record<string, unknown>,
  unwrapped: Record<string, unknown>,
  byId: Map<string, ModelDocument>,
  bySlug: Map<string, ModelDocument>,
): ModelDocument | undefined {
  const stagedId =
    str(root.stagedModelId) ??
    str(root.staged_model_id) ??
    str(unwrapped.stagedModelId) ??
    str(unwrapped.staged_model_id);
  if (stagedId && byId.has(stagedId)) return byId.get(stagedId);

  const inferenceId = str(unwrapped.id) ?? str(unwrapped.slug);
  if (inferenceId) {
    const tail = openRouterSlugTail(inferenceId);
    const match =
      bySlug.get(tail) ??
      bySlug.get(normalizeRegistrySlug(tail)) ??
      bySlug.get(inferenceId);
    if (match) return match;
  }

  return undefined;
}

export const migration015InferenceEnrichmentFromStaged: Migration = {
  name: "inference-enrichment-from-staged",
  version: 15,
  async up(db: Db): Promise<void> {
    const stagedModels = await db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({})
      .toArray();

    const { byId, bySlug } = buildStagedLookup(stagedModels);
    const inferenceCol = db.collection(INFERENCE_MODELS_COLLECTION);
    const inferenceDocs = await inferenceCol.find({}).toArray();

    let updated = 0;

    for (const rawDoc of inferenceDocs) {
      const root = rawDoc as Record<string, unknown>;
      const unwrapped = unwrapInferenceDocument(rawDoc as never) as Record<
        string,
        unknown
      >;
      const staged = resolveStagedForInference(root, unwrapped, byId, bySlug);
      if (!staged) continue;

      const patch: Record<string, unknown> = {};

      if (staged.description && !str(root.description)) {
        patch.description = staged.description;
      }
      if (staged.openRouter && stableJson(root.openRouter) !== stableJson(staged.openRouter)) {
        patch.openRouter = staged.openRouter;
      }
      if (
        staged.leaderboardScores &&
        Object.keys(staged.leaderboardScores).length > 0 &&
        stableJson(root.leaderboardScores) !== stableJson(staged.leaderboardScores)
      ) {
        patch.leaderboardScores = staged.leaderboardScores;
      }
      if (staged.latency && stableJson(root.latency) !== stableJson(staged.latency)) {
        patch.latency = staged.latency;
      }
      if (staged.releasedAt && !root.releasedAt) {
        patch.releasedAt = staged.releasedAt;
      }

      if (Object.keys(patch).length === 0) continue;

      await inferenceCol.updateOne({ _id: rawDoc._id }, { $set: patch });
      updated += 1;
    }

    console.log(`[015] Enriched ${updated} inference model(s) from staged catalog`);
  },
};
