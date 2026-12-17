import type { Db, ObjectId } from "mongodb";
import { InferenceModelRepository } from "../../../model-registry/workflows/catalog/inference-model.repository";
import {
  inferenceModelReadsImages,
  unwrapInferenceDocument,
} from "../../../model-registry/workflows/catalog/inference-registry.service";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";
import { PLATFORM_DEFAULTS } from "../../../../modules/system-config/system-config.schema";
import type { AttachmentLimits } from "../../../../quick-compare-rules";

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

function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * How many files, and how many bytes in all, one comparison may attach. Set in system configuration
 * (`maxQuickCompareAttachments`, `maxQuickCompareAttachmentsTotalMb`) per org, tier or globally.
 */
export async function resolveAttachmentLimits(db: Db, orgId: ObjectId): Promise<AttachmentLimits> {
  const config = new SystemConfigService(db);
  const [files, totalMb] = await Promise.all([
    config.getConfigForOrg("maxQuickCompareAttachments", orgId),
    config.getConfigForOrg("maxQuickCompareAttachmentsTotalMb", orgId),
  ]);
  return {
    maxFiles: Math.floor(positiveNumber(files, PLATFORM_DEFAULTS.maxQuickCompareAttachments)),
    maxTotalBytes: Math.floor(positiveNumber(totalMb, PLATFORM_DEFAULTS.maxQuickCompareAttachmentsTotalMb) * 1024 * 1024),
  };
}
