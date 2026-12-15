import type { Db } from "mongodb";
import { InferenceModelRepository } from "../../../model-registry/workflows/catalog/inference-model.repository";
import {
  inferenceModelReadsImages,
  unwrapInferenceDocument,
} from "../../../model-registry/workflows/catalog/inference-registry.service";

/**
 * Inference ids, from those given, of models that can't read images. A Quick Compare with an
 * attached image or PDF page only runs models that can.
 */
export async function modelsThatCannotReadImages(db: Db, inferenceIds: string[]): Promise<string[]> {
  const repo = new InferenceModelRepository(db);
  const readers = await Promise.all(inferenceIds.map(async (id) => {
    const doc = await repo.findOneByOpenRouterId(id);
    return doc !== null && inferenceModelReadsImages(unwrapInferenceDocument(doc));
  }));
  return inferenceIds.filter((_, index) => !readers[index]);
}
