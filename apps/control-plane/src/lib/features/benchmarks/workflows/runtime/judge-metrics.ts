/** LLM-judge scores: RAG claims and rubric criteria. One prompt template, structured verdicts. */
import { citedSentences } from "./citations";
import { retrievedContextTexts, userQueryText, type NormalizedRecord } from "./dataset-normalizer";
import { roundTo } from "./field-scoring";
import { JUDGE_METRIC_IDS, RETRIEVER_METRIC_IDS } from "./metric-ids";

export { JUDGE_METRIC_IDS, RETRIEVER_METRIC_IDS } from "./metric-ids";
export const PROMPT_TEMPLATE_ID = "rag-claim-v1";

export interface JudgeCompletion {
  text: string;
  tokenCount: number;
}

export interface JudgeCaller {
  completeText(input: { system: string; user: string }): Promise<JudgeCompletion>;
}

/** The judge's reply could not be read. Worth another attempt. */
export class JudgeReplyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JudgeReplyError";
  }
}

type Verdict = Record<string, unknown>;

export interface JudgeScores {
  scores: Record<string, number>;
  evidence: { prompt_template_id: string; metrics: Record<string, unknown> };
  tokens: number;
}

/** The passages a case's answer is judged against: what was retrieved, else what was shown, else the reference. */
export function passagesFor(record: NormalizedRecord): string[] {
  const observed = retrievedContextTexts(record);
  const fromObservation = observed.length > 0 ? observed : record.observedContexts;
  if (fromObservation.length > 0) return fromObservation;
  const presented = record.kind === "rag" ? record.context ?? [] : [];
  return presented.length > 0 ? presented : record.referenceContexts;
}

/** The chunks the model was shown, in the numbered order it saw them. */
export function presentedChunks(record: NormalizedRecord): string[] {
  const retrieved = retrievedContextTexts(record);
  return retrieved.length > 0 ? retrieved : record.context ?? [];
}

function parseObject(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new JudgeReplyError("judge response was not JSON");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new JudgeReplyError("judge response was not JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new JudgeReplyError("judge response was not an object");
  return parsed as Record<string, unknown>;
}

function claimsFrom(parsed: Record<string, unknown>): string[] {
  if (!Array.isArray(parsed.claims)) throw new JudgeReplyError("judge claims missing");
  return parsed.claims.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim());
}

function verdictsFrom(parsed: Record<string, unknown>, expected: number, flag: "supported" | "met", what: string): Verdict[] {
  const raw = parsed.verdicts;
  if (!Array.isArray(raw) || raw.length !== expected) throw new JudgeReplyError(`judge verdicts did not match the ${what}`);
  for (const row of raw) {
    if (!row || typeof row !== "object" || typeof (row as Verdict)[flag] !== "boolean") {
      throw new JudgeReplyError(`judge verdict missing ${flag}`);
    }
  }
  return raw as Verdict[];
}

function f1(precision: number, recall: number): number {
  return precision + recall === 0 ? 0 : roundTo((2 * precision * recall) / (precision + recall), 4);
}

function contextualPrecision(flags: boolean[]): number {
  let relevant = 0;
  let weighted = 0;
  flags.forEach((flag, index) => {
    if (!flag) return;
    relevant += 1;
    weighted += relevant / (index + 1);
  });
  return relevant === 0 ? 0 : roundTo(weighted / relevant, 4);
}

function share(rows: Verdict[], flag: "supported" | "met"): number {
  return rows.filter((row) => row[flag] === true).length;
}

function notScored(reason: string): { verdict: "not_scored"; reason: string } {
  return { verdict: "not_scored", reason };
}

/**
 * Judge scores for one case. `criteria` are the dataset's own, checked on every case.
 * `sharedPassages` means every case saw the same passages, so retriever metrics say nothing about a model.
 */
export async function scoreJudgeMetrics(input: {
  record: NormalizedRecord;
  actualOutput: string;
  metrics: string[];
  caller: JudgeCaller;
  sharedPassages: boolean;
  templateId?: string;
  criteria?: string[];
}): Promise<JudgeScores> {
  const { record, actualOutput, caller } = input;
  const templateId = input.templateId ?? PROMPT_TEMPLATE_ID;
  const requested = input.metrics.filter((metric) => JUDGE_METRIC_IDS.has(metric));
  const scores: Record<string, number> = {};
  const metricEvidence: Record<string, unknown> = {};
  const evidence = { prompt_template_id: templateId, metrics: metricEvidence };
  let tokens = 0;
  if (requested.length === 0) return { scores, evidence, tokens };

  const ask = async (system: string, user: string): Promise<Record<string, unknown>> => {
    const response = await caller.completeText({ system, user });
    tokens += response.tokenCount;
    return parseObject(response.text);
  };
  const extractClaims = async (text: string): Promise<string[]> =>
    claimsFrom(
      await ask(
        `Template ${templateId}. Extract atomic factual claims from the user text. Return JSON {"claims": ["..."]} and nothing else.`,
        text,
      ),
    );
  const judgeClaims = async (claims: string[], evidenceText: string): Promise<Verdict[]> =>
    verdictsFrom(
      await ask(
        `Template ${templateId}. Decide whether each claim is supported by the evidence. Use only the evidence. Do not use outside knowledge. ` +
          'Return JSON {"verdicts": [{"claim": "...", "supported": true, "reason": "..."}]} with one item per claim, in the same order.',
        JSON.stringify({ claims, evidence: evidenceText }),
      ),
      claims.length,
      "supported",
      "claims",
    );

  const passages = passagesFor(record);
  const question = userQueryText(record);
  const reference = record.reference || "";
  const has = (metric: string) => requested.includes(metric);

  if (has("faithfulness")) {
    if (!actualOutput.trim() || passages.length === 0) {
      metricEvidence.faithfulness = notScored("missing answer or passages");
    } else {
      const claims = await extractClaims(actualOutput);
      if (claims.length === 0) {
        scores.faithfulness = 1;
        metricEvidence.faithfulness = { verdicts: [], score: 1 };
      } else {
        const verdicts = await judgeClaims(claims, passages.join("\n\n"));
        const score = roundTo(share(verdicts, "supported") / verdicts.length, 4);
        scores.faithfulness = score;
        metricEvidence.faithfulness = { verdicts, score };
      }
    }
  }

  if (has("factual_correctness")) {
    if (!actualOutput.trim() || !reference.trim()) {
      metricEvidence.factual_correctness = notScored("missing answer or reference");
    } else {
      const answerClaims = await extractClaims(actualOutput);
      const referenceClaims = await extractClaims(reference);
      if (answerClaims.length === 0 && referenceClaims.length === 0) {
        scores.factual_correctness = 1;
        metricEvidence.factual_correctness = { score: 1, verdicts: [] };
      } else {
        const answerVerdicts = answerClaims.length > 0 ? await judgeClaims(answerClaims, reference) : [];
        const referenceVerdicts = referenceClaims.length > 0 ? await judgeClaims(referenceClaims, actualOutput) : [];
        const precision = answerVerdicts.length > 0 ? share(answerVerdicts, "supported") / answerVerdicts.length : 0;
        const recall = referenceVerdicts.length > 0 ? share(referenceVerdicts, "supported") / referenceVerdicts.length : 0;
        const score = f1(precision, recall);
        scores.factual_correctness = score;
        metricEvidence.factual_correctness = {
          score,
          precision: roundTo(precision, 4),
          recall: roundTo(recall, 4),
          answer_verdicts: answerVerdicts,
          reference_verdicts: referenceVerdicts,
        };
      }
    }
  }

  if (has("answer_relevancy")) {
    if (!question.trim() || !actualOutput.trim()) {
      metricEvidence.answer_relevancy = notScored("missing question or answer");
    } else {
      const parsed = await ask(
        `Template ${templateId}. Decide whether the answer addresses the question. Use only the question and the answer. ` +
          'Return JSON {"relevant": true, "reason": "..."} and nothing else.',
        JSON.stringify({ question, answer: actualOutput }),
      );
      if (typeof parsed.relevant !== "boolean") throw new JudgeReplyError("judge relevancy missing relevant");
      const score = parsed.relevant ? 1 : 0;
      scores.answer_relevancy = score;
      metricEvidence.answer_relevancy = { score, relevant: parsed.relevant, reason: parsed.reason ?? null };
    }
  }

  if (has("citation_accuracy")) {
    const cited = citedSentences(actualOutput);
    const chunks = presentedChunks(record);
    if (cited.length === 0) {
      // Only answers to prompts that ask for citations are scored.
      metricEvidence.citation_accuracy = notScored("answer cites no chunks");
    } else if (chunks.length === 0) {
      metricEvidence.citation_accuracy = notScored("missing chunks");
    } else {
      const items = cited.map((row) => ({
        sentence: row.sentence,
        cited_passages: row.chunks.filter((n) => n >= 1 && n <= chunks.length).map((n) => chunks[n - 1]),
      }));
      // A citation to a chunk that does not exist cannot support anything.
      const toJudge = items.filter((item) => item.cited_passages.length > 0);
      let verdicts: Verdict[] = [];
      if (toJudge.length > 0) {
        verdicts = verdictsFrom(
          await ask(
            `Template ${templateId}. For each sentence, decide whether its cited passages support it. Use only the cited passages. ` +
              'Return JSON {"verdicts": [{"sentence": "...", "supported": true, "reason": "..."}]} with one item per sentence, in the same order.',
            JSON.stringify({ sentences: toJudge }),
          ),
          toJudge.length,
          "supported",
          "claims",
        );
      }
      const score = roundTo(share(verdicts, "supported") / items.length, 4);
      scores.citation_accuracy = score;
      metricEvidence.citation_accuracy = {
        score,
        cited_sentences: items.length,
        invalid_citations: items.length - toJudge.length,
        verdicts,
      };
    }
  }

  if (has("rubric_score")) {
    // The dataset's criteria apply to every case; a case's own come after them.
    const rubric = [...new Set([...(input.criteria ?? []), ...record.rubric])];
    if (rubric.length === 0) {
      metricEvidence.rubric_score = notScored("no criteria");
    } else if (!actualOutput.trim()) {
      metricEvidence.rubric_score = notScored("missing answer");
    } else {
      const verdicts = verdictsFrom(
        await ask(
          `Template ${templateId}. Decide whether the answer meets each criterion. Judge only what the answer itself says. A criterion it does not clearly meet is not met. ` +
            'Return JSON {"verdicts": [{"criterion": "...", "met": true, "reason": "..."}]} with one item per criterion, in the same order.',
          JSON.stringify({ question, answer: actualOutput, criteria: rubric }),
        ),
        rubric.length,
        "met",
        "criteria",
      );
      const met = share(verdicts, "met");
      const score = roundTo(met / rubric.length, 4);
      scores.rubric_score = score;
      metricEvidence.rubric_score = { score, met, criteria: rubric.length, verdicts };
    }
  }

  const retriever = requested.filter((metric) => RETRIEVER_METRIC_IDS.has(metric));
  if (retriever.length > 0 && input.sharedPassages) {
    for (const metric of retriever) metricEvidence[metric] = notScored("passages are shared across candidates");
  } else if (retriever.length > 0 && passages.length === 0) {
    for (const metric of retriever) metricEvidence[metric] = notScored("missing passages");
  } else if (retriever.length > 0) {
    if (retriever.includes("contextual_precision") || retriever.includes("contextual_relevancy")) {
      if (!question.trim()) {
        for (const metric of ["contextual_precision", "contextual_relevancy"]) {
          if (retriever.includes(metric)) metricEvidence[metric] = notScored("missing question");
        }
      } else {
        const parsed = await ask(
          `Template ${templateId}. Decide whether each passage is relevant to the question.Use only the question and the passages. ` +
            'Return JSON {"verdicts": [{"passage": 0, "relevant": true, "reason": "..."}]} with one item per passage, in order.',
          JSON.stringify({ question, passages }),
        );
        const rows = parsed.verdicts;
        if (!Array.isArray(rows) || rows.length !== passages.length) {
          throw new JudgeReplyError("judge passage verdicts did not match the passages");
        }
        const flags = rows.map((row) => {
          if (!row || typeof row !== "object" || typeof (row as Verdict).relevant !== "boolean") {
            throw new JudgeReplyError("judge passage verdict missing relevant");
          }
          return (row as Verdict).relevant as boolean;
        });
        if (retriever.includes("contextual_relevancy")) {
          const score = roundTo(flags.filter(Boolean).length / flags.length, 4);
          scores.contextual_relevancy = score;
          metricEvidence.contextual_relevancy = { verdicts: rows, score };
        }
        if (retriever.includes("contextual_precision")) {
          const score = contextualPrecision(flags);
          scores.contextual_precision = score;
          metricEvidence.contextual_precision = { verdicts: rows, score };
        }
      }
    }
    if (retriever.includes("contextual_recall")) {
      if (!reference.trim()) {
        metricEvidence.contextual_recall = notScored("missing reference");
      } else {
        const claims = await extractClaims(reference);
        if (claims.length === 0) {
          scores.contextual_recall = 1;
          metricEvidence.contextual_recall = { verdicts: [], score: 1 };
        } else {
          const verdicts = await judgeClaims(claims, passages.join("\n\n"));
          const score = roundTo(share(verdicts, "supported") / verdicts.length, 4);
          scores.contextual_recall = score;
          metricEvidence.contextual_recall = { verdicts, score };
        }
      }
    }
  }

  return { scores, evidence, tokens };
}
