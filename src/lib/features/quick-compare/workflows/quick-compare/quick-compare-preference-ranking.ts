import type {
  QuickCompareJudgment,
  QuickCompareJudgmentPreference,
  QuickCompareJudgmentRater,
} from "./quick-compare.schema";

/** A vote as stored, or as the browser gets it (ids and dates as strings). */
export type Vote = Omit<QuickCompareJudgment, "createdAt" | "createdBy"> & { createdBy?: { toString(): string } };

export const QUICK_COMPARE_ELO_INITIAL = 1500;
export const QUICK_COMPARE_ELO_K = 32;
/** Prefer win-rate display emphasis when fewer than this many decisive votes. */
export const QUICK_COMPARE_ELO_MIN_VOTES = 10;

export interface ModelRankInput {
  inferenceId: string;
  displayName: string;
}

export interface ModelRankRow {
  inferenceId: string;
  displayName: string;
  elo: number;
  wins: number;
  losses: number;
  ties: number;
  bothPoor: number;
  games: number;
  starSum: number;
  starCount: number;
  meanStars: number | null;
}

export type LeaderboardSource = "human" | "llm_judge" | "both";

/** The same two models, whichever side each was on. */
export function isSamePair(
  a: Pick<QuickCompareJudgment, "leftInferenceId" | "rightInferenceId">,
  b: Pick<QuickCompareJudgment, "leftInferenceId" | "rightInferenceId">,
): boolean {
  return (a.leftInferenceId === b.leftInferenceId && a.rightInferenceId === b.rightInferenceId)
    || (a.leftInferenceId === b.rightInferenceId && a.rightInferenceId === b.leftInferenceId);
}

/**
 * One vote per person per pair: a later vote replaces the same person's earlier one. Judge votes,
 * and old votes with no recorded person, are all kept.
 */
export function latestVotes<T extends Vote>(judgments: readonly T[]): T[] {
  return judgments.filter((vote, index) => {
    if (vote.rater !== "user" || !vote.createdBy) return true;
    const voter = String(vote.createdBy);
    return !judgments.slice(index + 1).some((later) =>
      later.rater === "user" && later.createdBy && String(later.createdBy) === voter && isSamePair(later, vote));
  });
}

function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

function applyElo(
  ratingA: number,
  ratingB: number,
  scoreA: number,
): { nextA: number; nextB: number } {
  const ea = expectedScore(ratingA, ratingB);
  const eb = 1 - ea;
  const scoreB = 1 - scoreA;
  return {
    nextA: ratingA + QUICK_COMPARE_ELO_K * (scoreA - ea),
    nextB: ratingB + QUICK_COMPARE_ELO_K * (scoreB - eb),
  };
}

function preferenceToScoreA(
  preference: QuickCompareJudgmentPreference,
): number | null {
  switch (preference) {
    case "left":
      return 1;
    case "right":
      return 0;
    case "tie":
      return 0.5;
    case "both_poor":
      return null;
    default:
      return null;
  }
}

function raterMatches(
  rater: QuickCompareJudgmentRater,
  source: LeaderboardSource,
): boolean {
  if (source === "both") return true;
  if (source === "human") return rater === "user";
  return rater === "llm_judge";
}

function starForSide(
  judgment: Vote,
  side: "left" | "right",
): number | undefined {
  const value = judgment.stars?.[side];
  if (value == null) return undefined;
  if (value < 1 || value > 5) return undefined;
  return value;
}

/**
 * Aggregate pairwise judgments into Elo + W–L + optional mean stars.
 * Repeat votes count once (see latestVotes). Judgment order is preserved (online Elo). Models with no games stay at initial Elo.
 */
export function rankModelsFromJudgments(
  models: ModelRankInput[],
  judgments: readonly Vote[],
  source: LeaderboardSource = "human",
): ModelRankRow[] {
  const byId = new Map<string, ModelRankRow>();
  for (const model of models) {
    byId.set(model.inferenceId, {
      inferenceId: model.inferenceId,
      displayName: model.displayName,
      elo: QUICK_COMPARE_ELO_INITIAL,
      wins: 0,
      losses: 0,
      ties: 0,
      bothPoor: 0,
      games: 0,
      starSum: 0,
      starCount: 0,
      meanStars: null,
    });
  }

  const filtered = latestVotes(judgments).filter((j) => raterMatches(j.rater, source));

  for (const judgment of filtered) {
    const left = byId.get(judgment.leftInferenceId);
    const right = byId.get(judgment.rightInferenceId);
    if (!left || !right) continue;
    if (judgment.leftInferenceId === judgment.rightInferenceId) continue;

    const leftStar = starForSide(judgment, "left");
    const rightStar = starForSide(judgment, "right");
    if (leftStar != null) {
      left.starSum += leftStar;
      left.starCount += 1;
    }
    if (rightStar != null) {
      right.starSum += rightStar;
      right.starCount += 1;
    }

    const scoreA = preferenceToScoreA(judgment.preference);
    if (scoreA == null) {
      left.bothPoor += 1;
      right.bothPoor += 1;
      left.games += 1;
      right.games += 1;
      continue;
    }

    const { nextA, nextB } = applyElo(left.elo, right.elo, scoreA);
    left.elo = nextA;
    right.elo = nextB;
    left.games += 1;
    right.games += 1;

    if (judgment.preference === "left") {
      left.wins += 1;
      right.losses += 1;
    } else if (judgment.preference === "right") {
      right.wins += 1;
      left.losses += 1;
    } else {
      left.ties += 1;
      right.ties += 1;
    }
  }

  const rows = [...byId.values()].map((row) => ({
    ...row,
    elo: Math.round(row.elo),
    meanStars: row.starCount > 0 ? row.starSum / row.starCount : null,
  }));

  rows.sort((a, b) => {
    if (b.elo !== a.elo) return b.elo - a.elo;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (a.losses !== b.losses) return a.losses - b.losses;
    return a.displayName.localeCompare(b.displayName);
  });

  return rows;
}

export function countDecisiveVotes(
  judgments: readonly Vote[],
  source: LeaderboardSource = "human",
): number {
  return latestVotes(judgments).filter(
    (j) =>
      raterMatches(j.rater, source) &&
      (j.preference === "left" ||
        j.preference === "right" ||
        j.preference === "tie"),
  ).length;
}

/** Next challenger for champ-vs-unrated queue. */
export function nextUnratedChallenger(
  models: ModelRankInput[],
  champId: string,
  judgments: readonly Vote[],
  source: LeaderboardSource = "human",
): string | null {
  const ratedAgainstChamp = new Set<string>();
  for (const j of judgments) {
    if (!raterMatches(j.rater, source)) continue;
    if (j.leftInferenceId === champId) ratedAgainstChamp.add(j.rightInferenceId);
    if (j.rightInferenceId === champId) ratedAgainstChamp.add(j.leftInferenceId);
  }
  for (const model of models) {
    if (model.inferenceId === champId) continue;
    if (!ratedAgainstChamp.has(model.inferenceId)) return model.inferenceId;
  }
  return null;
}
