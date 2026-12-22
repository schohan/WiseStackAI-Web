/**
 * How often scheduled work repeats, and the limits on it. Shared by the API, the scheduler and the
 * pages. A limit is the fastest frequency allowed; a longer interval is stricter.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Fastest first. */
export const RUN_FREQUENCIES = [
	{ id: "quarter_hourly", label: "Every 15 minutes", ms: 15 * MINUTE },
	{ id: "half_hourly", label: "Every 30 minutes", ms: 30 * MINUTE },
	{ id: "hourly", label: "Every hour", ms: HOUR },
	{ id: "two_hourly", label: "Every 2 hours", ms: 2 * HOUR },
	{ id: "four_hourly", label: "Every 4 hours", ms: 4 * HOUR },
	{ id: "eight_hourly", label: "Every 8 hours", ms: 8 * HOUR },
	{ id: "twelve_hourly", label: "Every 12 hours", ms: 12 * HOUR },
	{ id: "daily", label: "Every day", ms: DAY },
	{ id: "weekly", label: "Every week", ms: 7 * DAY },
	{ id: "monthly", label: "Every 30 days", ms: 30 * DAY },
] as const;

export type RunFrequency = (typeof RUN_FREQUENCIES)[number]["id"];

/** What a limit covers: answer checks on comparisons' model choices, and scheduled benchmark runs. */
export const RUN_LIMIT_KINDS = ["comparisonWatch", "benchmark"] as const;
export type RunLimitKind = (typeof RUN_LIMIT_KINDS)[number];

export type RunLimits = Record<RunLimitKind, RunFrequency>;
/** Null: the organization sets no limit of its own, so the platform's applies. */
export type OrgRunLimits = Record<RunLimitKind, RunFrequency | null>;

/** The limit in force for one kind, and who set it. */
export interface RunLimit {
	fastest: RunFrequency;
	setBy: "platform" | "organization";
}

/** Platform limits until a superadmin changes them. */
export const DEFAULT_PLATFORM_LIMITS: RunLimits = { comparisonWatch: "daily", benchmark: "weekly" };

const BY_ID = new Map(RUN_FREQUENCIES.map((row) => [row.id as string, row]));

export function isRunFrequency(value: unknown): value is RunFrequency {
	return typeof value === "string" && BY_ID.has(value);
}

export function frequencyMs(frequency: RunFrequency): number {
	return BY_ID.get(frequency)!.ms;
}

export function frequencyLabel(frequency: RunFrequency): string {
	return BY_ID.get(frequency)!.label;
}

/** The label inside a sentence: "every day". */
export function frequencyWords(frequency: RunFrequency): string {
	return frequencyLabel(frequency).toLowerCase();
}

export function isFasterThan(frequency: RunFrequency, limit: RunFrequency): boolean {
	return frequencyMs(frequency) < frequencyMs(limit);
}

/** The slower of the two, so a saved choice never runs faster than the limit. */
export function strictest(a: RunFrequency, b: RunFrequency): RunFrequency {
	return isFasterThan(a, b) ? b : a;
}

export function allowedFrequencies(limit: RunFrequency): RunFrequency[] {
	return RUN_FREQUENCIES.filter((row) => !isFasterThan(row.id, limit)).map((row) => row.id);
}

/** The limit in force. The platform's wins a tie: it is the one the organization can't change. */
export function effectiveLimit(platform: RunFrequency, org: RunFrequency | null): RunLimit {
	return org && isFasterThan(platform, org)
		? { fastest: org, setBy: "organization" }
		: { fastest: platform, setBy: "platform" };
}

/** "The fastest your organization allows is every day." */
export function limitNote(limit: RunLimit): string {
	const who = limit.setBy === "organization" ? "your organization" : "the platform";
	return `The fastest ${who} allows is ${frequencyWords(limit.fastest)}.`;
}

/** What to say when a saved choice is now faster than the limit; null when it isn't. */
export function heldBackNote(chosen: RunFrequency, limit: RunLimit, source = "Chosen"): string | null {
	if (!isFasterThan(chosen, limit.fastest)) return null;
	const who = limit.setBy === "organization" ? "your organization" : "the platform";
	return `Runs ${frequencyWords(limit.fastest)}, the fastest ${who} allows. ${source}: ${frequencyWords(chosen)}.`;
}

/** Runs in 30 days, for the cost of a schedule. */
export function runsPerMonth(frequency: RunFrequency): number {
	return Math.max(1, Math.round((30 * DAY) / frequencyMs(frequency)));
}

/** "10 credits per run, about 300 a month" */
export function scheduleCostLabel(creditsPerRun: number, frequency: RunFrequency, run = "run"): string {
	const monthly = creditsPerRun * runsPerMonth(frequency);
	return `${creditsPerRun.toLocaleString()} ${creditsPerRun === 1 ? "credit" : "credits"} per ${run}, about ${monthly.toLocaleString()} a month`;
}

/** When a schedule is next due under its limit. */
export function nextRunAt(last: Date | string, chosen: RunFrequency, limit: RunFrequency): Date {
	return new Date(new Date(last).getTime() + frequencyMs(strictest(chosen, limit)));
}
