import type { Db } from "mongodb";
import {
  INFERENCE_MODELS_COLLECTION,
  normalizeRegistrySlug,
  openRouterSlugTail,
} from "../../features/model-registry/workflows/catalog/inference-model.schema.js";
import {
  pricingFromCatalogModel,
  pricingPer1kFromInferenceDoc,
  unwrapInferenceDocument,
} from "../../features/model-registry/workflows/catalog/inference-registry.service.js";
import type { ModelDocument, ModelPricing } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import type { Migration } from "../migration-runner.js";

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function pricingHasValue(p: ModelPricing): boolean {
  return p.input1kTokens > 0 || p.output1kTokens > 0;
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
  for (const raw of [
    m.modelSlug,
    m.artificialAnalysis?.modelSlug,
    m.identifier,
  ]) {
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

export const migration014InferencePricingFromStaged: Migration = {
  name: "inference-pricing-from-staged",
  version: 14,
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

      let pricing: ModelPricing | null = staged
        ? (pricingFromCatalogModel(staged) ?? staged.pricing)
        : null;

      if (!pricing || !pricingHasValue(pricing)) {
        pricing = pricingPer1kFromInferenceDoc(rawDoc as never);
      }

      if (!pricingHasValue(pricing)) continue;

      const existingPricing = stableJson(root.pricing ?? unwrapped.pricing);
      const newPricing = stableJson(pricing);
      if (existingPricing === newPricing) continue;

      await inferenceCol.updateOne({ _id: rawDoc._id }, { $set: { pricing } });
      updated += 1;
    }

    console.log(`[014] Updated pricing on ${updated} inference model(s)`);
  },
};
