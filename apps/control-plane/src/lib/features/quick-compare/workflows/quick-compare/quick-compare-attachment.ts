import type { Db } from "mongodb";
import { modelReadsImages } from "../../../../model-image-input";
import {
  INFERENCE_MODELS_COLLECTION,
  type InferenceModelDocument,
} from "../../../model-registry/workflows/catalog/inference-model.schema";
import { outputModalitiesFromInferenceDoc } from "../../../model-registry/workflows/catalog/inference-registry.service";

/**
 * Inference ids, from those given, of models that can't read images. A Quick Compare with an
 * attached image or PDF page only runs models that can.
 */
export async function modelsThatCannotReadImages(db: Db, inferenceIds: string[]): Promise<string[]> {
  if (inferenceIds.length === 0) return [];
  const docs = await db
    .collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION)
    .find({
      $or: [
        { id: { $in: inferenceIds } },
        { slug: { $in: inferenceIds } },
        { canonicalSlug: { $in: inferenceIds } },
        { canonical_slug: { $in: inferenceIds } },
      ],
    })
    .toArray();
  const readers = new Set<string>();
  for (const doc of docs) {
    if (!modelReadsImages({ capabilities: outputModalitiesFromInferenceDoc(doc) })) continue;
    for (const key of ["id", "slug", "canonicalSlug", "canonical_slug"]) {
      const value = (doc as Record<string, unknown>)[key];
      if (typeof value === "string") readers.add(value);
    }
  }
  return inferenceIds.filter((id) => !readers.has(id));
}
