export interface CriterionVerdict {
	criterion: string;
	met: boolean;
	reason?: string;
}

export type CriteriaChecklist =
	| { scored: true; met: number; total: number; verdicts: CriterionVerdict[] }
	| { scored: false; reason: string };

function record(value: unknown): Record<string, unknown> | null {
	return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * The criteria checklist for one answer, read from the judge's rubric_score evidence.
 * Null when the run did not score criteria for this answer.
 */
export function criteriaChecklist(evidence: unknown): CriteriaChecklist | null {
	const rubric = record(record(record(evidence)?.metrics)?.rubric_score);
	if (!rubric) return null;
	if (rubric.verdict === "not_scored") {
		return { scored: false, reason: typeof rubric.reason === "string" ? rubric.reason : "not scored" };
	}
	if (!Array.isArray(rubric.verdicts)) return null;
	const verdicts = rubric.verdicts.flatMap((row): CriterionVerdict[] => {
		const item = record(row);
		if (!item || typeof item.met !== "boolean") return [];
		return [{
			criterion: typeof item.criterion === "string" && item.criterion.trim() ? item.criterion : "Criterion",
			met: item.met,
			...(typeof item.reason === "string" && item.reason.trim() ? { reason: item.reason } : {}),
		}];
	});
	if (verdicts.length === 0) return null;
	return { scored: true, met: verdicts.filter((row) => row.met).length, total: verdicts.length, verdicts };
}
