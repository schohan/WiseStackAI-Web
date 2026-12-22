import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";
import { measureTokens } from "../../../lib/features/finops/workflows/portfolio/measured-tokens";

let db: Db;
let orgId: ObjectId;
let projectId: ObjectId;
const [approvedModel, otherModel] = [new ObjectId(), new ObjectId()];

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  [orgId, projectId] = [new ObjectId(), new ObjectId()];
});

async function run(runner: "mock" | "live", fields: Record<string, unknown> = {}): Promise<ObjectId> {
  const { insertedId } = await db.collection("benchmarks").insertOne({
    organizationId: orgId, projectId, status: "completed", createdAt: new Date(), modelSnapshots: [{ runner }], ...fields,
  });
  return insertedId;
}

const answer = (benchmarkId: ObjectId, modelId: ObjectId, promptTokens: number, completionTokens: number, attemptState = "succeeded") =>
  db.collection("benchmarkResults").insertOne({
    organizationId: orgId, benchmarkId, modelId, attemptState, metadata: { promptTokens, completionTokens },
  });

const comparison = (runner: string, outputs: unknown[]) =>
  db.collection("quickCompares").insertOne({ organizationId: orgId, projectId, status: "completed", runner, createdAt: new Date(), outputs });

const measure = () => measureTokens(db, orgId, projectId);

describe("measureTokens", () => {
  it("averages live runs and ignores sample runs, failed attempts and other projects", async () => {
    const live = await run("live");
    await answer(live, otherModel, 100, 10);
    await answer(live, otherModel, 301, 30);
    await answer(live, otherModel, 9_000, 9_000, "failed");
    await answer(await run("mock"), otherModel, 9_000, 9_000);
    await answer(await run("live", { projectId: new ObjectId() }), otherModel, 9_000, 9_000);

    expect(await measure()).toEqual({
      inputTokensPerRequest: 201, outputTokensPerRequest: 20, answers: 2, runs: 1, source: "benchmark", approvedOnly: false,
    });
  });

  it("uses only the approved models' answers when they have some", async () => {
    const live = await run("live", { approvedModel: { modelId: String(approvedModel) } });
    await answer(live, approvedModel, 100, 50);
    await answer(live, otherModel, 100, 900);

    expect(await measure()).toMatchObject({ outputTokensPerRequest: 50, answers: 1, approvedOnly: true });
  });

  it("falls back to live comparisons, then to nothing", async () => {
    await comparison("mock", [{ inputTokenCount: 13, outputTokenCount: 22 }]);
    expect(await measure()).toBeNull();

    await comparison("live", [
      { inputTokenCount: 200, outputTokenCount: 100, error: null },
      { inputTokenCount: 200, outputTokenCount: 300, error: null },
      { inputTokenCount: 200, outputTokenCount: 1, error: "Timed out" },
      { tokenCount: 80, error: null },
    ]);
    expect(await measure()).toEqual({
      inputTokensPerRequest: 200, outputTokensPerRequest: 200, answers: 2, runs: 1, source: "comparison", approvedOnly: false,
    });
  });
});
