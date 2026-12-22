/** What the workload form starts with before anyone enters their own figures. */
export const STARTING_WORKLOAD = {
	requestsPerPeriod: 10_000,
	requestPeriod: "month",
	inputTokensPerRequest: 1_000,
	outputTokensPerRequest: 250,
	daysPerMonth: 30,
} as const;

/** Where a number came from: the form's starting figure, someone's own estimate, the project's runs, or production usage someone entered. */
export type NumberSource = "default" | "estimate" | "measured" | "usage";

export interface WorkloadSources {
	/** Never "measured": WiseStack does not see production traffic, only totals someone gives it ("usage"). */
	requests: Exclude<NumberSource, "measured">;
	inputTokens: NumberSource;
	outputTokens: NumberSource;
}

export const STARTING_SOURCES: WorkloadSources = { requests: "default", inputTokens: "default", outputTokens: "default" };

interface WorkloadNumbers {
	requestsPerMonth: number;
	inputTokensPerRequest: number;
	outputTokensPerRequest: number;
}

/** The saved sources, or for a plan saved without them: a number equal to the starting figure was never changed. */
export function workloadSources(workload: WorkloadNumbers, saved?: WorkloadSources | null): WorkloadSources {
	if (saved) return saved;
	return {
		requests: workload.requestsPerMonth === STARTING_WORKLOAD.requestsPerPeriod ? "default" : "estimate",
		inputTokens: workload.inputTokensPerRequest === STARTING_WORKLOAD.inputTokensPerRequest ? "default" : "estimate",
		outputTokens: workload.outputTokensPerRequest === STARTING_WORKLOAD.outputTokensPerRequest ? "default" : "estimate",
	};
}

/** How many of the three numbers are still starting figures. While any is, the cost is a placeholder. */
export function startingNumberCount(sources: WorkloadSources): number {
	return Object.values(sources).filter((source) => source === "default").length;
}

export function requestsPerMonth(scenario: { requestsPerPeriod: number; requestPeriod: "day" | "month"; daysPerMonth: number }): number {
	return scenario.requestPeriod === "day" ? scenario.requestsPerPeriod * scenario.daysPerMonth : scenario.requestsPerPeriod;
}
