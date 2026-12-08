import type { Db } from "mongodb";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import type { ScoringEvidence } from "./model-scoring.schema";

type EvidenceSource = Pick<
  QuickCompareDocument,
  "categoryId" | "models" | "runner" | "runs" | "winnerInferenceId" | "winnerRunId"
>;

/**
 * Tally Quick Compare winners per category. Only live runs count: mock runs
 * return canned output, so a pick there says nothing about the model. A model's
 * expected wins are 1 / candidates for each decided compare it was in, so a win
 * among two models counts less than a win among five.
 */
export function evidenceFromQuickCompares(docs: EvidenceSource[]): ScoringEvidence {
  const out: ScoringEvidence = {};
  for (const doc of docs) {
    const winner = doc.winnerInferenceId;
    if (!winner || !doc.categoryId) continue;
    const run = doc.winnerRunId ? doc.runs?.find((r) => r.id === doc.winnerRunId) : undefined;
    const models = run?.models ?? doc.models ?? [];
    const runner = run?.runner ?? doc.runner;
    if (runner !== "live") continue;

    const ids = [...new Set(models.map((m) => m.inferenceId).filter(Boolean))];
    if (ids.length < 2 || !ids.includes(winner)) continue;

    const category = (out[doc.categoryId] ??= {});
    for (const id of ids) {
      const row = (category[id] ??= { wins: 0, expected: 0, compares: 0 });
      row.compares += 1;
      row.expected += 1 / ids.length;
      if (id === winner) row.wins += 1;
    }
  }
  return out;
}

export async function loadScoringEvidence(db: Db): Promise<ScoringEvidence> {
  const docs = await db
    .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
    .find(
      { winnerInferenceId: { $type: "string", $ne: "" } },
      {
        projection: {
          categoryId: 1,
          models: 1,
          runner: 1,
          runs: 1,
          winnerInferenceId: 1,
          winnerRunId: 1,
        },
      },
    )
    .toArray();
  return evidenceFromQuickCompares(docs);
}
