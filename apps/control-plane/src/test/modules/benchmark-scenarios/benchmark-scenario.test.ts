import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import type { Db } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BenchmarkScenarioService } from "../../../lib/modules/benchmark-scenarios/benchmark-scenario.service.js";
import { BENCHMARK_SCENARIO_SEEDS } from "../../../lib/modules/benchmark-scenarios/benchmark-scenario.catalog.js";
import { BENCHMARK_SCENARIOS_COLLECTION } from "../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema.js";

let db: Db;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

describe("BenchmarkScenarioService", () => {
  it("returns the built-in catalog before seed data is applied", async () => {
    const service = new BenchmarkScenarioService(db);

    const scenarios = await service.listScenarios();

    expect(scenarios.length).toBeGreaterThan(0);
    expect(scenarios.some((scenario) => scenario.id === "PII_DETECTION")).toBe(true);
  });

  it("loads scenarios from MongoDB when the catalog is seeded", async () => {
    const now = new Date();
    await db.collection(BENCHMARK_SCENARIOS_COLLECTION).insertMany(
      BENCHMARK_SCENARIO_SEEDS.slice(0, 2).map((scenario) => ({
        ...scenario,
        createdAt: now,
        updatedAt: now,
      })),
    );
    const service = new BenchmarkScenarioService(db);

    const scenarios = await service.listScenarios({ category: "Security" });

    expect(scenarios).toHaveLength(1);
    expect(scenarios[0].id).toBe("PII_DETECTION");
  });
});
