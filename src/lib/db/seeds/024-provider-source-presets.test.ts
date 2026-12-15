import type { Db } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, teardownTestDb } from "../../../test/helpers/mongodb";
import { PROVIDER_CONNECTIONS_COLLECTION } from "../../features/model-ingestion/workflows/source-management/provider-connection.schema";
import {
  PROVIDER_SOURCE_PRESETS_COLLECTION,
  providerSourcePresetsSchema,
  type ProviderSourcePresetDocument,
} from "../../features/model-ingestion/workflows/source-management/provider-source-preset";
import { seed024ProviderSourcePresets } from "./024-provider-source-presets";

describe("provider source preset validation", () => {
  const preset = {
    id: "openrouter",
    name: "OpenRouter",
    description: "Discover and run models.",
    kind: "inference",
    availability: "available",
    defaults: {
      slug: "openrouter",
      adapter: "openrouter",
      apiBaseUrl: "https://openrouter.ai/api/v1",
    },
  };

  it("rejects duplicate stable IDs", () => {
    expect(() => providerSourcePresetsSchema.parse([preset, preset])).toThrow("Duplicate preset ID");
  });

  it("rejects defaults containing credentials", () => {
    expect(() => providerSourcePresetsSchema.parse([
      { ...preset, defaults: { ...preset.defaults, apiKey: "example" } },
    ])).toThrow("Unrecognized key");
    expect(() => providerSourcePresetsSchema.parse([
      { ...preset, defaults: { ...preset.defaults, apiBaseUrl: "https://example:password@openrouter.ai/api/v1" } },
    ])).toThrow("without credentials");
  });

  it("requires a catalog provider slug for a direct preset", () => {
    expect(() => providerSourcePresetsSchema.parse([
      { ...preset, defaults: { ...preset.defaults, adapter: "openai-compatible" } },
    ])).toThrow("Direct presets require a catalog provider slug");
  });
});

describe("provider source preset seed", () => {
  let db: Db;

  beforeAll(async () => {
    db = await setupTestDb();
  });

  afterAll(teardownTestDb);

  it("upserts the configured presets by stable ID and preserves connected sources", async () => {
    const connections = db.collection(PROVIDER_CONNECTIONS_COLLECTION);
    const connection = await connections.insertOne({ slug: "openrouter", status: "active", name: "Existing source" });

    await seed024ProviderSourcePresets.run(db);
    await seed024ProviderSourcePresets.run(db);

    const docs = await db.collection<ProviderSourcePresetDocument>(PROVIDER_SOURCE_PRESETS_COLLECTION)
      .find().sort({ position: 1 }).toArray();
    expect(docs.map(({ _id }) => _id)).toEqual([
      "openrouter", "anthropic", "artificial-analysis", "amazon-bedrock", "azure-openai",
      "google-vertex-ai", "nebius-token-factory",
    ]);
    expect(docs.filter(({ preset }) => preset.availability === "available")).toHaveLength(3);
    expect(docs[2].preset.kind).toBe("enrichment");
    expect(await connections.countDocuments()).toBe(1);
    expect(await connections.findOne({ _id: connection.insertedId })).toMatchObject({
      slug: "openrouter", status: "active", name: "Existing source",
    });
  });
});
