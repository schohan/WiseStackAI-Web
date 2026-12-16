import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../test/helpers/mongodb";
import { migration032BenchmarkGovernance } from "./032-benchmark-governance";
import { BENCHMARK_RUN_IDEMPOTENCY_INDEX, migration036BenchmarkRunIdempotencyIndex } from "./036-benchmark-run-idempotency-index";

describe("benchmark run idempotency index", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("idempotency-index"));
    await migration032BenchmarkGovernance.up(db);
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  it("before the fix, an organisation could hold only one benchmark without a run key", async () => {
    const benchmarks = db.collection("benchmarks");
    await benchmarks.insertOne({ organizationId: orgId, kind: "definition", name: "first" });
    await expect(benchmarks.insertOne({ organizationId: orgId, kind: "definition", name: "second" })).rejects.toThrow(/E11000/);
    await benchmarks.deleteMany({});
  });

  it("after the fix, definitions and decision records coexist, and keyed runs stay unique", async () => {
    await migration036BenchmarkRunIdempotencyIndex.up(db);
    await migration036BenchmarkRunIdempotencyIndex.up(db); // safe to run twice
    const benchmarks = db.collection("benchmarks");
    const indexes = (await benchmarks.indexes()).map((index) => index.name);
    expect(indexes).toContain(BENCHMARK_RUN_IDEMPOTENCY_INDEX);
    expect(indexes).not.toContain("benchmarkRun_definition_idempotency_unique");

    await benchmarks.insertMany([
      { organizationId: orgId, kind: "definition", name: "a" },
      { organizationId: orgId, kind: "definition", name: "b" },
      { organizationId: orgId, kind: "decision", name: "c" },
    ]);
    const definitionId = new ObjectId();
    await benchmarks.insertOne({ organizationId: orgId, kind: "run", definitionId, idempotencyKey: "run-1" });
    await expect(
      benchmarks.insertOne({ organizationId: orgId, kind: "run", definitionId, idempotencyKey: "run-1" }),
    ).rejects.toThrow(/E11000/);
    await benchmarks.insertOne({ organizationId: orgId, kind: "run", definitionId, idempotencyKey: "run-2" });
  });
});
