/**
 * Extra attempts after the first try when a job does not set Retries.
 * The execution plane, result checks, and the page poller all use this cap.
 */
export const DEFAULT_JOB_MAX_RETRIES = 2;

/** First try plus retries. A blank or invalid value uses the default. */
export function jobAttemptBudget(maxRetries: number | null | undefined): number {
	const retries =
		typeof maxRetries === "number" && Number.isFinite(maxRetries)
			? Math.max(0, Math.floor(maxRetries))
			: DEFAULT_JOB_MAX_RETRIES;
	return retries + 1;
}
