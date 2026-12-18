import { missingWords } from "../workflows/runtime/text-overlap";
import { OVERLAP_METRICS } from "./metric-labels";

interface ScoredAnswer {
	actualOutput: string;
	expectedOutput: string;
	evaluatorEvidence?: unknown;
	metadata: Record<string, unknown>;
}

const MAX_WORDS = 12;

function record(value: unknown): Record<string, unknown> | null {
	return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * One line on why an answer got a score: the expected words it missed for overlap metrics,
 * or the judge's reason for judged ones. Null when there is nothing to say (criteria have
 * their own checklist).
 */
export function scoreReason(metric: string, answer: ScoredAnswer): string | null {
	if (OVERLAP_METRICS.has(metric) && answer.expectedOutput.trim()) {
		const missing = missingWords(answer.actualOutput, answer.expectedOutput);
		if (missing.length === 0) return "Uses every word of the expected answer.";
		const shown = missing.slice(0, MAX_WORDS).join(", ");
		const more = missing.length > MAX_WORDS ? ` and ${missing.length - MAX_WORDS} more` : "";
		return `Missing from the answer: ${shown}${more}.`;
	}
	if (metric === "rubric_score") return null;
	const evidence = record(answer.evaluatorEvidence ?? answer.metadata.evaluatorEvidence);
	const detail = record(record(evidence?.metrics)?.[metric]);
	const reason = typeof detail?.reason === "string" ? detail.reason.trim() : "";
	if (!reason) return null;
	return detail?.verdict === "not_scored" ? `Not scored: ${reason}` : reason;
}
