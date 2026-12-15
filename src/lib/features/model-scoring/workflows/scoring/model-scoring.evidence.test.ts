import { describe, expect, it } from "vitest";
import { evidenceFromQuickCompares } from "./model-scoring.evidence";

const models = (...ids: string[]) =>
  ids.map((inferenceId, i) => ({
    inferenceId,
    displayName: inferenceId,
    providerSlug: "acme",
    rank: i + 1,
    finalScore: 50,
  }));

describe("evidenceFromQuickCompares", () => {
  it("tallies live winners per category with chance-adjusted expectations", () => {
    const out = evidenceFromQuickCompares([
      { categoryId: "code", runner: "live", winnerInferenceId: "a", models: models("a", "b") },
      { categoryId: "code", runner: "live", winnerInferenceId: "a", models: models("a", "b", "c", "d") },
    ]);
    expect(out.code!.a).toEqual({ wins: 2, expected: 0.75, compares: 2 });
    expect(out.code!.b).toEqual({ wins: 0, expected: 0.75, compares: 2 });
    expect(out.code!.c).toEqual({ wins: 0, expected: 0.25, compares: 1 });
  });

  it("ignores mock runs, undecided compares and winners outside the candidates", () => {
    const out = evidenceFromQuickCompares([
      { categoryId: "code", runner: "mock", winnerInferenceId: "a", models: models("a", "b") },
      { categoryId: "code", runner: "live", models: models("a", "b") },
      { categoryId: "code", runner: "live", winnerInferenceId: "z", models: models("a", "b") },
      { categoryId: "code", runner: "live", winnerInferenceId: "a", models: models("a") },
    ]);
    expect(out).toEqual({});
  });

  it("uses the run the winner was picked from", () => {
    const out = evidenceFromQuickCompares([
      {
        categoryId: "text-generation",
        runner: "mock",
        models: models("x", "y"),
        winnerInferenceId: "a",
        winnerRunId: "r1",
        runs: [
          {
            id: "r1",
            prompt: "p",
            models: models("a", "b"),
            outputs: [],
            status: "completed",
            runner: "live",
            createdAt: new Date(),
          },
        ],
      },
    ]);
    expect(Object.keys(out["text-generation"]!)).toEqual(["a", "b"]);
  });
});
