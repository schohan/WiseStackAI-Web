import type { Db } from "mongodb";
import { InferenceModelRepository } from "../../../model-registry/workflows/catalog/inference-model.repository";
import {
  pricingPer1kFromInferenceDoc,
  unwrapInferenceDocument,
} from "../../../model-registry/workflows/catalog/inference-registry.service";
import type { ModelPricing } from "../../../model-registry/workflows/catalog/model-registry.schema";

/** Registry token rates for inference ids, keyed by the id the caller asked for. */
export async function loadInferenceRateSnapshots(
  db: Db,
  inferenceIds: string[],
): Promise<Map<string, ModelPricing>> {
  const unique = [...new Set(inferenceIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return new Map();
  const repo = new InferenceModelRepository(db);
  const entries = await Promise.all(
    unique.map(async (id) => {
      const doc = await repo.findOneByOpenRouterId(id);
      if (!doc) return null;
      const pricing = pricingPer1kFromInferenceDoc(unwrapInferenceDocument(doc));
      return [id, pricing] as const;
    }),
  );
  return new Map(entries.filter((entry): entry is readonly [string, ModelPricing] => entry !== null));
}
