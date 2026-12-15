import { describe, expect, it } from "vitest";
import {
  QUICK_COMPARE_ELO_INITIAL,
  countDecisiveVotes,
  nextUnratedChallenger,
  rankModelsFromJudgments,
} from "./quick-compare-preference-ranking";
import type { QuickCompareJudgment } from "./quick-compare.schema";

const models = [
  { inferenceId: "a", displayName: "Alpha" },
  { inferenceId: "b", displayName: "Beta" },
  { inferenceId: "c", displayName: "Gamma" },
];

function j(
  partial: Omit<QuickCompareJudgment, "id" | "createdAt" | "rater"> & {
    rater?: QuickCompareJudgment["rater"];
    id?: string;
  },
): QuickCompareJudgment {
  return {
    id: partial.id ?? "j1",
    createdAt: new Date("2026-01-01"),
    rater: partial.rater ?? "user",
    leftInferenceId: partial.leftInferenceId,
    rightInferenceId: partial.rightInferenceId,
    preference: partial.preference,
    stars: partial.stars,
  };
}

describe("rankModelsFromJudgments", () => {
  it("starts all models at the initial Elo with no judgments", () => {
    const rows = rankModelsFromJudgments(models, []);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.elo === QUICK_COMPARE_ELO_INITIAL)).toBe(true);
    expect(rows.every((r) => r.games === 0)).toBe(true);
  });

  it("raises the winner and lowers the loser", () => {
    const rows = rankModelsFromJudgments(models, [
      j({
        leftInferenceId: "a",
        rightInferenceId: "b",
        preference: "left",
      }),
    ]);
    const alpha = rows.find((r) => r.inferenceId === "a")!;
    const beta = rows.find((r) => r.inferenceId === "b")!;
    expect(alpha.elo).toBeGreaterThan(QUICK_COMPARE_ELO_INITIAL);
    expect(beta.elo).toBeLessThan(QUICK_COMPARE_ELO_INITIAL);
    expect(alpha.wins).toBe(1);
    expect(beta.losses).toBe(1);
    expect(rows[0].inferenceId).toBe("a");
  });

  it("treats ties as draws and both_poor as games without Elo change", () => {
    const rows = rankModelsFromJudgments(models, [
      j({
        id: "1",
        leftInferenceId: "a",
        rightInferenceId: "b",
        preference: "tie",
      }),
      j({
        id: "2",
        leftInferenceId: "a",
        rightInferenceId: "c",
        preference: "both_poor",
      }),
    ]);
    const alpha = rows.find((r) => r.inferenceId === "a")!;
    const beta = rows.find((r) => r.inferenceId === "b")!;
    const gamma = rows.find((r) => r.inferenceId === "c")!;
    expect(alpha.ties).toBe(1);
    expect(beta.ties).toBe(1);
    expect(alpha.bothPoor).toBe(1);
    expect(gamma.bothPoor).toBe(1);
    expect(gamma.elo).toBe(QUICK_COMPARE_ELO_INITIAL);
  });

  it("filters by rater source and averages stars", () => {
    const judgments = [
      j({
        id: "1",
        leftInferenceId: "a",
        rightInferenceId: "b",
        preference: "left",
        rater: "user",
        stars: { left: 5, right: 2 },
      }),
      j({
        id: "2",
        leftInferenceId: "a",
        rightInferenceId: "b",
        preference: "right",
        rater: "llm_judge",
        stars: { left: 1, right: 5 },
      }),
    ];
    const human = rankModelsFromJudgments(models, judgments, "human");
    expect(human[0].inferenceId).toBe("a");
    expect(human.find((r) => r.inferenceId === "a")!.meanStars).toBe(5);

    const judge = rankModelsFromJudgments(models, judgments, "llm_judge");
    expect(judge[0].inferenceId).toBe("b");

    expect(countDecisiveVotes(judgments, "human")).toBe(1);
    expect(countDecisiveVotes(judgments, "both")).toBe(2);
  });
});

describe("nextUnratedChallenger", () => {
  it("returns the first model not yet paired with the champ", () => {
    const judgments = [
      j({
        leftInferenceId: "a",
        rightInferenceId: "b",
        preference: "left",
      }),
    ];
    expect(nextUnratedChallenger(models, "a", judgments)).toBe("c");
    expect(nextUnratedChallenger(models, "a", [
      ...judgments,
      j({
        id: "2",
        leftInferenceId: "c",
        rightInferenceId: "a",
        preference: "right",
      }),
    ])).toBeNull();
  });
});
