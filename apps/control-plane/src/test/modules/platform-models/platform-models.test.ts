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

  it("falls back to the environment variable, then unset", async () => {
    expect((await resolvePlatformModel(db, "goldenSynthesis")).source).toBe("unset");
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
});
