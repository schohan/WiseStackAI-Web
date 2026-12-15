import type { Db } from "mongodb";
import { STAGED_MODELS_COLLECTION } from "../../features/model-registry/workflows/catalog/model-registry.schema.js";
import {
  mergeSupportFlagsIntoCapabilities,
  STAGED_SUPPORT_FLAG_FIELDS,
} from "../../features/model-registry/workflows/catalog/registry-capabilities.js";
import type { Migration } from "../migration-runner.js";

function hasStagedSupportField(doc: Record<string, unknown>): boolean {
  return STAGED_SUPPORT_FLAG_FIELDS.some((field) => field in doc);
}

export const migration011RemoveStagedModelSupportFlags: Migration = {
  name: "remove-staged-model-support-flags",
  version: 11,
  async up(db: Db): Promise<void> {
    const col = db.collection(STAGED_MODELS_COLLECTION);
    const cursor = col.find({
      $or: STAGED_SUPPORT_FLAG_FIELDS.map((field) => ({ [field]: { $exists: true } })),
    });

    let updated = 0;

    for await (const doc of cursor) {
      const raw = doc as Record<string, unknown>;
      if (!hasStagedSupportField(raw)) continue;

      const existingCaps = Array.isArray(raw.capabilities)
        ? raw.capabilities.filter((value): value is string => typeof value === "string")
        : [];

      const capabilities = mergeSupportFlagsIntoCapabilities(existingCaps, raw);
      const unset = Object.fromEntries(
        STAGED_SUPPORT_FLAG_FIELDS.filter((field) => field in raw).map((field) => [field, ""]),
      );

      await col.updateOne(
        { _id: doc._id },
        {
          $set: { capabilities, updatedAt: new Date() },
          ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
        },
      );
      updated++;
    }

    console.log(
      `[011] Removed supports* fields from ${updated} staged model document(s)`,
    );
  },
};
