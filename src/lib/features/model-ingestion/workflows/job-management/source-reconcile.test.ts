import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";
import { InferenceModelRepository } from "../../../model-registry/workflows/catalog/inference-model.repository";
import { INFERENCE_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/inference-model.schema";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import type { ProviderConnectionDocument } from "../source-management/provider-connection.schema";
import { ingestDirectProviderModels } from "./direct-provider-ingest";
import { buildStagedModelUpsertFromOpenRouter } from "./openrouter-ingest";
import { emptyRegistryRefreshStats } from "./registry-refresh.schema";
import { upsertStagedModel } from "./registry-refresh.worker";

const compliance = {
  hipaa: false,
  gdpr: false,
  soc2: false,
  dataResidency: [] as string[],
};

function providerDoc(now: Date): ProviderDocument {
  return {
    _id: new ObjectId(),
    name: "Anthropic",
    slug: "anthropic",
    regions: [],
    dataProcessingLocations: [],
    complianceCertifications: [],
    sourceKeys: { openrouter: "anthropic" },
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
}

function stagedDoc(
  providerId: ObjectId,
  identifier: string,
  extra: Partial<ModelDocument> = {},
): ModelDocument {
  const now = new Date();
  return {
    _id: new ObjectId(),
    providerId,
    identifier,
    modelSlug: identifier,
    displayName: identifier,
    capabilities: ["chat"],
    contextWindow: 0,
    pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
    leaderboardScores: {},
    deploymentOptions: ["api"],
    compliance,
    status: "active",
    dataQuality: "partial",
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

function connectionDoc(now: Date): ProviderConnectionDocument {
  return {
    _id: new ObjectId(),
    name: "Anthropic",
    slug: "anthropic-direct",
    description: "",
    adapter: "anthropic",
    apiBaseUrl: "https://api.anthropic.com/v1",
    catalogProviderSlug: "anthropic",
    status: "active",
    credentials: {},
    createdAt: now,
    updatedAt: now,
  };
}

describe("primary source dedup", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("registry"));
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    const collections = await db.listCollections().toArray();
    for (const collection of collections) {
      await db.collection(collection.name).deleteMany({});
    }
  });

  afterAll(async () => {
    await client.close();
    await server.stop();
  });

  it("links a direct model onto OpenRouter and inserts only models OpenRouter does not list", async () => {
    const now = new Date();
    const provider = providerDoc(now);
    await db.collection<ProviderDocument>(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).insertMany([
      stagedDoc(provider._id, "claude-sonnet-4.5", {
        displayName: "Claude Sonnet 4.5",
        openRouter: { canonicalSlug: "anthropic/claude-sonnet-4.5" },
        primarySource: "openrouter",
      }),
      stagedDoc(provider._id, "claude-3.5-haiku", {
        openRouter: { canonicalSlug: "anthropic/claude-3.5-haiku" },
        primarySource: "openrouter",
      }),
      stagedDoc(provider._id, "claude-3-5-haiku", {
        openRouter: { canonicalSlug: "anthropic/claude-3-5-haiku" },
        primarySource: "openrouter",
      }),
    ]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: "claude-sonnet-4-5-20250929", display_name: "Claude Sonnet 4.5" },
              { id: "claude-opus-4-7-20260101", display_name: "Claude Opus 4.7" },
              { id: "claude-3-5-haiku-20241022", display_name: "Claude Haiku 3.5" },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const stats = emptyRegistryRefreshStats();
    await ingestDirectProviderModels(
      db,
      connectionDoc(now),
      "test-key",
      stats,
      new AbortController().signal,
      new ObjectId(),
    );

    const rows = await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).find({}).toArray();
    expect(rows).toHaveLength(4);
    expect(stats.modelsCreated).toBe(1);
    expect(stats.modelsSkipped).toBe(2);

    const sonnet = rows.find((row) => row.identifier === "claude-sonnet-4.5");
    expect(sonnet?.sourceAliases?.direct?.nativeId).toBe("claude-sonnet-4-5-20250929");
    expect(sonnet?.primarySource).toBe("openrouter");

    const opus = rows.find((row) => row.identifier === "claude-opus-4-7-20260101");
    expect(opus?.primarySource).toBe("direct");
    expect(opus?.sourceAliases?.direct?.nativeId).toBe("claude-opus-4-7-20260101");
    expect(rows.some((row) => row.identifier === "claude-3-5-haiku-20241022")).toBe(false);
  });

  it("absorbs a direct-only row when OpenRouter lists the model and keeps the old inference id", async () => {
    const now = new Date();
    const provider = providerDoc(now);
    const direct = stagedDoc(provider._id, "claude-opus-4-7-20260101", {
      displayName: "Claude Opus 4.7",
      primarySource: "direct",
      sourceAliases: {
        direct: {
          connectionSlug: "anthropic-direct",
          nativeId: "claude-opus-4-7-20260101",
          fetchedAt: now,
        },
      },
    });
    await db.collection<ProviderDocument>(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).insertOne(direct);
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
      id: "anthropic/claude-opus-4-7-20260101",
      name: "Claude Opus 4.7",
      providerSlug: "anthropic",
      modelSlug: "claude-opus-4-7-20260101",
      stagedModelId: direct._id.toString(),
    });

    const payload = buildStagedModelUpsertFromOpenRouter({
      id: "anthropic/claude-opus-4.7",
      name: "Claude Opus 4.7",
      context_length: 200000,
    });
    const stats = emptyRegistryRefreshStats();
    await upsertStagedModel(db, provider, payload, stats, {
      jobId: new ObjectId(),
      openRouterId: "anthropic/claude-opus-4.7",
      providerSlug: "anthropic",
    });

    const rows = await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).find({}).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.identifier).toBe("claude-opus-4.7");
    expect(rows[0]?.primarySource).toBe("openrouter");
    expect(rows[0]?.sourceAliases?.direct?.nativeId).toBe("claude-opus-4-7-20260101");
    expect(rows[0]?._id.equals(direct._id)).toBe(true);
    expect(stats.modelsUpdated).toBe(1);
    expect(stats.modelsCreated).toBe(0);

    const repo = new InferenceModelRepository(db);
    const byOld = await repo.findOneByOpenRouterId("anthropic/claude-opus-4-7-20260101");
    const byNew = await repo.findOneByOpenRouterId("anthropic/claude-opus-4.7");
    expect(byOld?._id.equals(byNew?._id ?? new ObjectId())).toBe(true);
    expect(byNew?.id).toBe("anthropic/claude-opus-4.7");
    expect(byNew?.aliases).toEqual(["anthropic/claude-opus-4-7-20260101"]);
  });

  it("does not absorb a curated direct-only row", async () => {
    const now = new Date();
    const provider = providerDoc(now);
    await db.collection<ProviderDocument>(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).insertOne(
      stagedDoc(provider._id, "claude-opus-4-7-20260101", {
        primarySource: "direct",
        dataQuality: "complete",
      }),
    );

    const payload = buildStagedModelUpsertFromOpenRouter({
      id: "anthropic/claude-opus-4.7",
      name: "Claude Opus 4.7",
    });
    const stats = emptyRegistryRefreshStats();
    await upsertStagedModel(db, provider, payload, stats, {
      jobId: new ObjectId(),
      openRouterId: "anthropic/claude-opus-4.7",
      providerSlug: "anthropic",
    });

    const rows = await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).find({}).toArray();
    expect(rows).toHaveLength(2);
    expect(stats.modelsCreated).toBe(1);
    expect(rows.some((row) => row.identifier === "claude-opus-4-7-20260101" && row.dataQuality === "complete")).toBe(true);
    expect(rows.some((row) => row.identifier === "claude-opus-4.7" && row.primarySource === "openrouter")).toBe(true);
  });
});
