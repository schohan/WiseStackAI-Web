import type { Db } from "mongodb";
import { InferenceRegistryService } from "../../../model-registry/workflows/catalog/inference-registry.service";

export async function syncCollectionModelIds(
  db: Db,
  inferenceIds: string[],
  existingModelIds: string[] = [],
): Promise<string[]> {
  const registry = new InferenceRegistryService(db);
  const { modelIds } = await registry.resolveCatalogModelIds(inferenceIds);
  const merged = new Set([...existingModelIds, ...modelIds]);
  return [...merged];
}
