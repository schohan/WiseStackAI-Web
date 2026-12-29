/**
 * The pass mark: the lowest score, in whole percent, an answer may have on any measure and still
 * pass. A project's own mark wins over its organization's, which wins over the default. Scores
 * don't depend on it, so a change also re-reads runs that already finished.
 */
export const DEFAULT_PASS_MARK = 65;

export interface PassMarkLevels {
	/** The project's own mark, or null while it follows the organization. */
	project: number | null;
	/** The organization's own mark, or null while it follows the default. */
	organization: number | null;
}

export interface PassMark {
	percent: number;
	source: "project" | "organization" | "default";
}

export function resolvePassMark({ project, organization }: PassMarkLevels): PassMark {
	if (project !== null) return { percent: project, source: "project" };
	if (organization !== null) return { percent: organization, source: "organization" };
	return { percent: DEFAULT_PASS_MARK, source: "default" };
}

export const PASS_MARK_RULE = "Enter a whole number from 1 to 100.";

/** At 0 nothing could fail, so the lowest mark is 1. */
export function isPassMark(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100;
}
