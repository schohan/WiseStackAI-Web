/** Metrics scored by an LLM judge. */
export const JUDGE_METRIC_IDS = new Set([
  "faithfulness",
  "factual_correctness",
  "answer_relevancy",
  "contextual_precision",
  "contextual_recall",
  "contextual_relevancy",
  "citation_accuracy",
  "rubric_score",
]);

/** Judge metrics that grade the retrieved context rather than the answer. */
export const RETRIEVER_METRIC_IDS = new Set(["contextual_precision", "contextual_recall", "contextual_relevancy"]);
