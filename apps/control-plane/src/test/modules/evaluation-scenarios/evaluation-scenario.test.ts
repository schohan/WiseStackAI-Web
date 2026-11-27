import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import type { Db } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { EvaluationScenarioService } from "../../../lib/modules/evaluation-scenarios/evaluation-scenario.service.js";
import { EVALUATION_SCENARIO_SEEDS } from "../../../lib/modules/evaluation-scenarios/evaluation-scenario.catalog.js";
import { EVALUATION_SCENARIOS_COLLECTION } from "../../../lib/modules/evaluation-scenarios/evaluation-scenario.schema.js";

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

describe("EvaluationScenarioService", () => {
  it("returns the built-in catalog before seed data is applied", async () => {
    const service = new EvaluationScenarioService(db);

    const scenarios = await service.listScenarios();

    expect(scenarios.length).toBeGreaterThan(0);
    expect(scenarios.some((scenario) => scenario.id === "PII_DETECTION")).toBe(true);
  });

  it("loads scenarios from MongoDB when the catalog is seeded", async () => {
    const now = new Date();
    await db.collection(EVALUATION_SCENARIOS_COLLECTION).insertMany(
      EVALUATION_SCENARIO_SEEDS.slice(0, 2).map((scenario) => ({
        ...scenario,
        createdAt: now,
        updatedAt: now,
      })),
    );
    const service = new EvaluationScenarioService(db);

    const scenarios = await service.listScenarios({ category: "Security" });

    expect(scenarios).toHaveLength(1);
    expect(scenarios[0].id).toBe("PII_DETECTION");
  });
});
