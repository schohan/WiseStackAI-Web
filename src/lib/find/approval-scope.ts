/**
 * A project has one current approved model per scenario. Work with no scenario counts as one
 * scenario, General. Shared by the server (replacing approvals) and the client (grouping them).
 */

export const GENERAL_SCENARIO_KEY = "general";

/** The key approvals are grouped by: the scenario id, or "general" when there is none. */
export function scenarioKey(scenarioId: string | null | undefined): string {
	return scenarioId?.trim() || GENERAL_SCENARIO_KEY;
}

/** True once a later approval in the same project and scenario replaced this one. */
export function isSupersededApproval(approved: { supersededAt?: unknown } | null | undefined): boolean {
	return Boolean(approved?.supersededAt);
}

/** An approval that still stands: set, and not replaced. */
export function isCurrentApproval(approved: { supersededAt?: unknown } | null | undefined): boolean {
	return Boolean(approved) && !isSupersededApproval(approved);
}
