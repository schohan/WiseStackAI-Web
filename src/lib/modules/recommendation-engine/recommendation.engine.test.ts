import { ObjectId } from "mongodb";
import { expect, it } from "vitest";
import type { ModelDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";
import type { ProjectDocument } from "../projects/project.schema";
import { generateRecommendations } from "./recommendation.engine";

const model = (displayName: string, price: number, mmlu: number) =>
  ({
    _id: new ObjectId(),
    providerId: new ObjectId(),
    displayName,
    pricing: { input1kTokens: price, output1kTokens: price, currency: "USD" },
    contextWindow: 8_000,
    leaderboardScores: { mmlu },
    compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
  }) as unknown as ModelDocument;
const project = { requirements: {} } as ProjectDocument;

it("ranks a router on performance only, never on cost or value", () => {
  const { recommendations } = generateRecommendations(project, [model("Router", -1000, 90), model("Dear", 0.05, 80), model("Cheap", 0.01, 70)], new Map());
  expect(recommendations.map((pick) => [pick.tier, pick.modelName])).toEqual([
    ["performance", "Router"],
    ["budget", "Cheap"],
    ["balanced", "Cheap"],
  ]);
});

it("makes no cost pick when no model has a known price", () => {
  const { recommendations } = generateRecommendations(project, [model("Router", -1000, 90), model("Router 2", -1000, 80)], new Map());
  expect(recommendations.map((pick) => pick.tier)).toEqual(["performance"]);
});
