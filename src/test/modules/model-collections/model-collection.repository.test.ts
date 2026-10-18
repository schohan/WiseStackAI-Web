import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { ModelCollectionRepository } from "../../../lib/features/model-collections/workflows/collections/model-collection.repository.js";
import { MODEL_COLLECTIONS_COLLECTION } from "../../../lib/features/model-collections/workflows/collections/model-collection.schema.js";

describe("ModelCollectionRepository", () => {
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const userId = new ObjectId();

  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it("dedupes inference ids on create and merge", async () => {
    await clearTestDb();
    const db = (await import("../../helpers/mongodb.js")).getTestDb();
    const repo = new ModelCollectionRepository(db, orgId);

    const created = await repo.create(
      {
        teamId: teamId.toString(),
        name: "Chat stack",
        inferenceIds: ["openai/gpt-4o", "openai/gpt-4o", "anthropic/claude-3.5-sonnet"],
        visibility: "team",
      },
      userId,
    );

    expect(created.inferenceIds).toEqual(["openai/gpt-4o", "anthropic/claude-3.5-sonnet"]);

    const updated = await repo.update(created._id, {
      addInferenceIds: ["openai/gpt-4o", "google/gemini-2.0-flash"],
    });

    expect(updated?.inferenceIds).toEqual([
      "openai/gpt-4o",
      "anthropic/claude-3.5-sonnet",
      "google/gemini-2.0-flash",
    ]);

    const listed = await repo.findAccessible(teamId, { userId });
    expect(listed).toHaveLength(1);
    expect(listed[0].name).toBe("Chat stack");

    await db.collection(MODEL_COLLECTIONS_COLLECTION).deleteMany({});
  });
});
