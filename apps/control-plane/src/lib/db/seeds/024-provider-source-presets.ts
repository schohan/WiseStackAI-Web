import { readFile } from "node:fs/promises";
import {
  PROVIDER_SOURCE_PRESETS_COLLECTION,
  providerSourcePresetsSchema,
  type ProviderSourcePresetDocument,
} from "../../features/model-ingestion/workflows/source-management/provider-source-preset.js";
import type { Seed } from "./001-rbac.js";

const presetFile = new URL("../../../../config/provider-source-presets.json", import.meta.url);

export const seed024ProviderSourcePresets: Seed = {
  name: "provider-source-presets",
  version: 24,
  async run(db) {
    const presets = providerSourcePresetsSchema.parse(JSON.parse(await readFile(presetFile, "utf8")));
    await db.collection<ProviderSourcePresetDocument>(PROVIDER_SOURCE_PRESETS_COLLECTION).bulkWrite(
      presets.map((preset, position) => ({
        replaceOne: {
          filter: { _id: preset.id },
          replacement: { _id: preset.id, preset, position },
          upsert: true,
        },
      })),
    );
  },
};
