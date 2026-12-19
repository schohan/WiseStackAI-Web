/** When the organization's drift checks run, in words. */

export interface DriftScheduleView {
	paused: boolean;
	schedule: "daily" | "weekly";
	lastRunAt: string | null;
	/** When the schedule was created. */
	since: string;
}

const HOUR = 3_600_000;
/** How late a run may be before the page says so: maintenance runs it at its own pace. */
const GRACE_HOURS = 12;

/** True when a scheduled run should have happened by now and didn't. */
export function scheduleOverdue(schedule: DriftScheduleView, now = Date.now()): boolean {
	if (schedule.paused) return false;
	const interval = schedule.schedule === "weekly" ? 7 * 24 : 24;
	const from = Date.parse(schedule.lastRunAt ?? schedule.since);
	// The first run is due at once; later ones wait a full interval.
	const due = schedule.lastRunAt ? interval : 0;
	return now - from > (due + GRACE_HOURS) * HOUR;
}

/** "3 answer checks, 3 credits per run", or that nothing paid runs. */
export function runCostLabel(answerChecks: number, creditsPerCheck: number): string {
	if (answerChecks === 0) return "no paid checks on";
	const credits = answerChecks * creditsPerCheck;
	return `${answerChecks} answer ${answerChecks === 1 ? "check" : "checks"}, ${credits} ${credits === 1 ? "credit" : "credits"} per run`;
}
