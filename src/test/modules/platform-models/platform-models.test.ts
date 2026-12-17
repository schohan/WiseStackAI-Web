import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";
import { INFERENCE_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/inference-model.schema";
import { PROVIDER_CONNECTIONS_COLLECTION } from "../../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";
import { AUDIT_LOGS_COLLECTION } from "../../../lib/modules/audit/audit.schema";
import {
  SYSTEM_CONFIG_COLLECTION,
  ConfigValidationError,
} from "../../../lib/modules/system-config/system-config.schema";
import {
  clearPlatformModel,
  resolvePlatformModel,
  searchEligibleModels,
  setOrgPlatformModel,
  setPlatformModel,
} from "../../../lib/modules/platform-models/platform-models";

let db: Db;
const actorId = new ObjectId();
const ctx = { headers: new Headers(), actorId };
const originalSynthesis = process.env.SYNTHESIS_INFERENCE_ID;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  delete process.env.SYNTHESIS_INFERENCE_ID;
  delete process.env.OPENROUTER_API_KEY;
  await db.collection(PROVIDER_CONNECTIONS_COLLECTION).insertOne({
    name: "OpenRouter",
    slug: "openrouter",
    description: "",
    adapter: "openrouter",
    status: "active",
    credentials: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
    id: "openai/gpt-4o-mini",
    name: "GPT-4o mini",
  });
});

afterEach(() => {
  if (originalSynthesis === undefined) delete process.env.SYNTHESIS_INFERENCE_ID;
  else process.env.SYNTHESIS_INFERENCE_ID = originalSynthesis;
});

describe("platform model resolver", () => {
  it("uses the settings value ahead of the environment variable", async () => {
    process.env.SYNTHESIS_INFERENCE_ID = "anthropic/claude";
    await setPlatformModel(db, "goldenSynthesis", "openai/gpt-4o-mini", ctx);
    const resolved = await resolvePlatformModel(db, "goldenSynthesis");
    expect(resolved.inferenceId).toBe("openai/gpt-4o-mini");
    expect(resolved.displayName).toBe("GPT-4o mini");
    expect(resolved.source).toBe("settings");
    expect(resolved.environmentInferenceId).toBe("anthropic/claude");

    const audits = await db.collection(AUDIT_LOGS_COLLECTION).find({ action: "system.config_update" }).toArray();
    expect(audits.length).toBeGreaterThan(0);
  });

  it("falls back to the environment variable, then an automatic default, then unset", async () => {
    const picked = await resolvePlatformModel(db, "goldenSynthesis");
    expect(picked.source).toBe("default");
    expect(picked.inferenceId).toBe("openai/gpt-4o-mini");
    await db.collection(PROVIDER_CONNECTIONS_COLLECTION).deleteMany({});
    await db.collection(SYSTEM_CONFIG_COLLECTION).deleteMany({});
    expect((await resolvePlatformModel(db, "goldenSynthesis")).source).toBe("unset");
    await db.collection(PROVIDER_CONNECTIONS_COLLECTION).insertOne({
      name: "OpenRouter", slug: "openrouter", description: "", adapter: "openrouter", status: "active",
      credentials: {}, createdAt: new Date(), updatedAt: new Date(),
    });
    process.env.SYNTHESIS_INFERENCE_ID = "openai/gpt-4o-mini";
    const fromEnv = await resolvePlatformModel(db, "goldenSynthesis");
    expect(fromEnv.source).toBe("environment");
    expect(fromEnv.inferenceId).toBe("openai/gpt-4o-mini");
    expect(fromEnv.displayName).toBe("GPT-4o mini");
  });

  it("clears the settings override", async () => {
    await setPlatformModel(db, "goldenSynthesis", "openai/gpt-4o-mini", ctx);
    process.env.SYNTHESIS_INFERENCE_ID = "openai/gpt-4o-mini";
    const cleared = await clearPlatformModel(db, "goldenSynthesis", ctx);
    expect(cleared.source).toBe("environment");
    const stored = await db.collection(SYSTEM_CONFIG_COLLECTION).findOne({
      key: "platformModels.goldenSynthesis",
    });
    expect(stored).toBeNull();
  });

  it("rejects a model with no provider connection and searches eligible models", async () => {
    await db.collection(PROVIDER_CONNECTIONS_COLLECTION).deleteMany({});
    await expect(setPlatformModel(db, "goldenSynthesis", "openai/gpt-4o-mini", ctx)).rejects.toBeInstanceOf(
      ConfigValidationError,
    );
    await db.collection(PROVIDER_CONNECTIONS_COLLECTION).insertOne({
      name: "OpenRouter",
      slug: "openrouter",
      description: "",
      adapter: "openrouter",
      status: "active",
      credentials: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const matches = await searchEligibleModels(db, "gpt-4o");
    expect(matches.map((row) => row.inferenceId)).toEqual(["openai/gpt-4o-mini"]);
    expect(await searchEligibleModels(db, "g")).toEqual([]);
  });

  it("stores the automatic default once and reuses it", async () => {
    await resolvePlatformModel(db, "goldenSynthesis");
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({ id: "openai/gpt-4.1-mini", name: "GPT-4.1 mini" });
    await db.collection(INFERENCE_MODELS_COLLECTION).deleteOne({ id: "openai/gpt-4o-mini" });
    const again = await resolvePlatformModel(db, "goldenSynthesis");
    expect(again.defaultInferenceId).toBe("openai/gpt-4o-mini");
  });

  it("lets an org choose its own model ahead of the platform's", async () => {
    const orgId = new ObjectId();
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({ id: "openai/gpt-4.1-mini", name: "GPT-4.1 mini" });
    await setOrgPlatformModel(db, orgId, "goldenSynthesis", "openai/gpt-4.1-mini", ctx);
    const forOrg = await resolvePlatformModel(db, "goldenSynthesis", orgId);
    expect(forOrg).toMatchObject({ source: "org", inferenceId: "openai/gpt-4.1-mini" });
    expect((await resolvePlatformModel(db, "goldenSynthesis", new ObjectId())).source).toBe("default");
    await setOrgPlatformModel(db, orgId, "goldenSynthesis", null, ctx);
    expect((await resolvePlatformModel(db, "goldenSynthesis", orgId)).source).toBe("default");
  });

  it("only accepts a model that reads images for image generation", async () => {
    await db.collection(INFERENCE_MODELS_COLLECTION).updateOne(
      { id: "openai/gpt-4o-mini" },
      { $set: { capabilities: ["Text-to-text"] } },
    );
    await expect(setPlatformModel(db, "imageSynthesis", "openai/gpt-4o-mini", ctx)).rejects.toBeInstanceOf(
      ConfigValidationError,
    );
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
      id: "google/gemini-2.0-flash-001", name: "Gemini 2.0 Flash", capabilities: ["Text-to-text", "Vision"],
    });
    expect(await searchEligibleModels(db, "flash", "image")).toEqual([
      expect.objectContaining({ inferenceId: "google/gemini-2.0-flash-001" }),
    ]);
    expect((await resolvePlatformModel(db, "imageSynthesis")).inferenceId).toBe("google/gemini-2.0-flash-001");
  });

  it("takes only chat models that accept audio or video for audio and video, and never picks one by itself", async () => {
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany([
      { id: "amazon/nova-2-lite-v1", name: "Nova 2 Lite", status: "active", capabilities: ["Text-to-text", "Chat", "Video understanding"] },
      { id: "deepgram/nova-3", name: "Nova 3", status: "active", capabilities: ["Speech-to-text"] },
    ]);
    const unused = await resolvePlatformModel(db, "audioVideoSynthesis");
    expect(unused).toMatchObject({ source: "unset", inferenceId: null, defaultInferenceId: null });

    expect((await searchEligibleModels(db, "nova", "audio_video")).map((row) => row.inferenceId)).toEqual(["amazon/nova-2-lite-v1"]);
    expect(await searchEligibleModels(db, "gpt-4o", "audio_video")).toEqual([]);
    await expect(setPlatformModel(db, "audioVideoSynthesis", "deepgram/nova-3", ctx)).rejects.toThrow(/does not write text/);
    await expect(setPlatformModel(db, "audioVideoSynthesis", "openai/gpt-4o-mini", ctx)).rejects.toThrow(/audio or video/);

    await setPlatformModel(db, "audioVideoSynthesis", "amazon/nova-2-lite-v1", ctx);
    expect(await resolvePlatformModel(db, "audioVideoSynthesis")).toMatchObject({ source: "settings", inferenceId: "amazon/nova-2-lite-v1" });
    expect((await clearPlatformModel(db, "audioVideoSynthesis", ctx)).source).toBe("unset");
  });

  it("takes only embedding models for similarity, and picks a preferred one by itself", async () => {
    expect((await resolvePlatformModel(db, "driftSimilarity")).inferenceId).toBeNull();
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany([
      { id: "openai/text-embedding-3-small", name: "Text Embedding 3 Small", status: "active", capabilities: ["Embedding"] },
      { id: "acme/embed-lite", name: "Embed Lite", status: "active", capabilities: ["Embedding"] },
    ]);
    expect(await resolvePlatformModel(db, "driftSimilarity")).toMatchObject({
      source: "default",
      inferenceId: "openai/text-embedding-3-small",
    });
    expect((await searchEligibleModels(db, "embed", "embedding")).map((row) => row.inferenceId).sort()).toEqual([
      "acme/embed-lite",
      "openai/text-embedding-3-small",
    ]);
    await expect(setPlatformModel(db, "driftSimilarity", "openai/gpt-4o-mini", ctx)).rejects.toThrow(/not an embedding model/);
    await setPlatformModel(db, "driftSimilarity", "acme/embed-lite", ctx);
    expect(await resolvePlatformModel(db, "driftSimilarity")).toMatchObject({ source: "settings", inferenceId: "acme/embed-lite" });
  });
});
