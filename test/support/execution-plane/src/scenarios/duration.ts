/** Minimum mock job duration — mirrors real evaluation runtimes. */
export const MIN_JOB_DURATION_MS = 2 * 60 * 1000;

/** Maximum mock job duration — mirrors real evaluation runtimes. */
export const MAX_JOB_DURATION_MS = 10 * 60 * 1000;

/** Random duration in [2 min, 10 min] inclusive. */
export function randomJobDurationMs(): number {
  const span = MAX_JOB_DURATION_MS - MIN_JOB_DURATION_MS;
  return MIN_JOB_DURATION_MS + Math.floor(Math.random() * (span + 1));
}
