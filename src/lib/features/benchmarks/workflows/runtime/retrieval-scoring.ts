/**
 * Retrieval cases: rank a case's corpus by embedding similarity and score the ranking.
 * Relevance is binary: a document is relevant when its id is in the case's `relevantIds`.
 */
import { roundTo } from "./field-scoring";

export const RETRIEVAL_K = 5;
export const RETRIEVAL_METRICS = new Set(["recall_at_5", "mrr", "ndcg_at_5"]);

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) dot += a[i] * b[i];
  for (const x of a) normA += x * x;
  for (const y of b) normB += y * y;
  const norm = Math.sqrt(normA) * Math.sqrt(normB);
  return norm ? dot / norm : 0;
}

/** Document ids, most similar to the query first. Ties keep corpus order. */
export function rankCorpus(query: number[], documents: Array<[string, number[]]>): string[] {
  return documents
    .map(([id, vector], position) => ({ id, position, score: cosine(query, vector) }))
    .sort((a, b) => b.score - a.score || a.position - b.position)
    .map((doc) => doc.id);
}

/** The ranking a retrieval unit stored as its output: a JSON list of ids. Anything else ranks nothing. */
export function rankedIdsFromOutput(actualOutput: string): string[] {
  try {
    const value = JSON.parse(actualOutput);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function firstHitRank(relevantIds: string[], rankedIds: string[]): number | null {
  const relevant = new Set(relevantIds);
  const index = rankedIds.findIndex((id) => relevant.has(id));
  return index === -1 ? null : index + 1;
}

export function scoreRetrieval(relevantIds: string[], rankedIds: string[], k = RETRIEVAL_K): Record<string, number> {
  const relevant = new Set(relevantIds);
  if (relevant.size === 0) return { recall_at_5: 0, mrr: 0, ndcg_at_5: 0 };
  const hits = rankedIds.slice(0, k).map((id) => (relevant.has(id) ? 1 : 0));
  const recall = hits.reduce((a: number, b) => a + b, 0) / Math.min(relevant.size, k);
  const first = firstHitRank(relevantIds, rankedIds);
  const mrr = first ? 1 / first : 0;
  const dcg = hits.reduce((sum: number, hit, i) => sum + hit / Math.log2(i + 2), 0);
  let ideal = 0;
  for (let position = 1; position <= Math.min(relevant.size, k); position++) ideal += 1 / Math.log2(position + 1);
  return { recall_at_5: roundTo(recall, 4), mrr: roundTo(mrr, 4), ndcg_at_5: roundTo(dcg / ideal, 4) };
}
