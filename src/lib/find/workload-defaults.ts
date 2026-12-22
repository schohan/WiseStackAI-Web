/** What the workload form starts with before anyone enters their own figures. */
export const STARTING_WORKLOAD = {
	requestsPerPeriod: 10_000,
	requestPeriod: "month",
	inputTokensPerRequest: 1_000,
	outputTokensPerRequest: 250,
	daysPerMonth: 30,
} as const;

interface WorkloadNumbers {
	requestsPerMonth: number;
	inputTokensPerRequest: number;
	outputTokensPerRequest: number;
}

/** True when a saved plan still holds the starting figures, so its cost says nothing about the project. */
export function isStartingWorkload(workload: WorkloadNumbers): boolean {
	return (
		workload.requestsPerMonth === STARTING_WORKLOAD.requestsPerPeriod &&
		workload.inputTokensPerRequest === STARTING_WORKLOAD.inputTokensPerRequest &&
		workload.outputTokensPerRequest === STARTING_WORKLOAD.outputTokensPerRequest
	);
}
