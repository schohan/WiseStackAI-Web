import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { AdminRegistryService } from "../../../lib/features/model-registry/workflows/catalog/admin-registry.service.js";
import {
  InferenceModelNotPromotedError,
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";
import { INFERENCE_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/inference-model.schema.js";
import { AUDIT_LOGS_COLLECTION } from "../../../lib/modules/audit/audit.schema.js";

let db: Db;
let service: AdminRegistryService;

const actorId = new ObjectId();
const ctx = { headers: new Headers(), actorId };

beforeAll(async () => {
  db = await setupTestDb();
  service = new AdminRegistryService(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

function makeProvider(overrides?: Partial<ProviderDocument>): ProviderDocument {
  const now = new Date();
  return {
    _id: new ObjectId(),
    name: "OpenAI",
    slug: "openai",
    regions: [],
    dataProcessingLocations: [],
    complianceCertifications: [],
    status: "active",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeStaged(
  providerId: ObjectId,
  overrides?: Partial<ModelDocument>,
): ModelDocument {
  const now = new Date();
  return {
    _id: new ObjectId(),
    providerId,
    identifier: "gpt-4o",
    displayName: "GPT-4o",
    capabilities: ["chat"],
    contextWindow: 128_000,
    pricing: { input1kTokens: 0.0025, output1kTokens: 0.01, currency: "USD" },
    benchmarks: {},
    deploymentOptions: ["api"],
    compliance: { hipaa: false, gdpr: true, soc2: true, dataResidency: [] },
    status: "active",
    dataQuality: "complete",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("AdminRegistryService promote audit", () => {
  it("logs a single model.create for an individual promote", async () => {
    const provider = makeProvider();
    const staged = makeStaged(provider._id);
    await db.collection(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection(STAGED_MODELS_COLLECTION).insertOne(staged);

    await service.promoteStagedModel(staged._id.toString(), ctx);

    const entries = await db.collection(AUDIT_LOGS_COLLECTION).find().toArray();
    expect(entries.map((entry) => entry.action)).toEqual(["model.create"]);
    expect(entries[0].after?.summary).toBe("Created openai/gpt-4o");
  });

  it("logs one model.bulk_promote and no per-model create events", async () => {
    const provider = makeProvider();
    const stagedA = makeStaged(provider._id, {
      identifier: "gpt-4o",
      displayName: "GPT-4o",
    });
    const stagedB = makeStaged(provider._id, {
      identifier: "gpt-4.1",
      displayName: "GPT-4.1",
    });
    await db.collection(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection(STAGED_MODELS_COLLECTION).insertMany([stagedA, stagedB]);

    const result = await service.promoteStagedModelsBulk({}, ctx);

    expect(result.succeeded.created).toBe(2);
    expect(result.failed).toHaveLength(0);

    const entries = await db.collection(AUDIT_LOGS_COLLECTION).find().toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0].action).toBe("model.bulk_promote");
    expect(entries[0].after?.summary).toBe(
      "2 created, 0 updated, 0 unchanged, 0 skipped, 0 failed",
    );
  });

  it("removes the inference catalog document and logs model.demote", async () => {
    const provider = makeProvider();
    const staged = makeStaged(provider._id);
    await db.collection(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection(STAGED_MODELS_COLLECTION).insertOne(staged);

    const promoted = await service.promoteStagedModel(staged._id.toString(), ctx);
    await db.collection(AUDIT_LOGS_COLLECTION).deleteMany({});

    const result = await service.demoteStagedModel(staged._id.toString(), ctx);

    expect(result.inferenceId).toBe(promoted.inferenceId);
    expect(
      await db.collection(INFERENCE_MODELS_COLLECTION).countDocuments(),
    ).toBe(0);
    expect(
      await db.collection(STAGED_MODELS_COLLECTION).countDocuments(),
    ).toBe(1);

    const listed = await service.listStagedModels({});
    expect(listed.models[0]?.hasInferenceModel).toBe(false);

    const entries = await db.collection(AUDIT_LOGS_COLLECTION).find().toArray();
    expect(entries.map((entry) => entry.action)).toEqual(["model.demote"]);
    expect(entries[0].after?.summary).toBe("Removed openai/gpt-4o from inference");
  });

  it("rejects demote when the staged model is not in the inference catalog", async () => {
    const provider = makeProvider();
    const staged = makeStaged(provider._id);
    await db.collection(PROVIDERS_COLLECTION).insertOne(provider);
    await db.collection(STAGED_MODELS_COLLECTION).insertOne(staged);

    await expect(service.demoteStagedModel(staged._id.toString(), ctx)).rejects.toBeInstanceOf(
      InferenceModelNotPromotedError,
    );
  });
});
