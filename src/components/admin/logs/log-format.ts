import type { LogEntry } from "../../../lib/modules/admin/log-file";
import type { LogOutcome, LogTotals, RequestSummary } from "../../../lib/modules/admin/log-search";

export type Names = Record<string, string>;

export type LogAnswer = LogTotals & {
	requests?: RequestSummary[];
	entries?: LogEntry[];
	names: Names;
	matched: { orgs: string[] | null; users: string[] | null };
	notice: string | null;
};

export const OUTCOMES: Record<LogOutcome, { label: string; badge: string; fill: string }> = {
	ok: { label: "OK", badge: "badge--neutral", fill: "bg-brand-500 dark:bg-brand-400" },
	warning: { label: "Warnings", badge: "badge--warning", fill: "bg-amber-500" },
	error: { label: "Errors", badge: "badge--danger", fill: "bg-red-500" },
};

export function levelBadge(level: string): string {
	if (level === "error" || level === "fatal") return "badge--danger";
	return level === "warn" ? "badge--warning" : "badge--neutral";
}

export function formatDuration(ms: number | null): string {
	if (ms === null) return "—";
	if (ms < 1_000) return `${Math.round(ms)} ms`;
	if (ms < 59_950) return `${(ms / 1_000).toFixed(1)} s`;
	const seconds = Math.round(ms / 1_000);
	return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function formatTime(ms: number | null): string {
	if (ms === null) return "—";
	return new Date(ms).toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
}

/** The status the user got, unless it hides the trouble: a 202 whose job failed later. */
export function resultLabel({ status, outcome }: Pick<RequestSummary, "status" | "outcome">): string {
	if (status !== null && (outcome === "ok" || status >= 400)) return String(status);
	return outcome === "ok" ? "Done" : outcome === "error" ? "Failed" : "Warning";
}

/** "Invite someone", or the method and path when the request has no name. */
export function requestTitle(request: RequestSummary): string {
	return request.name ?? (request.path ? `${request.method ?? ""} ${request.path}`.trim() : "Background work");
}
