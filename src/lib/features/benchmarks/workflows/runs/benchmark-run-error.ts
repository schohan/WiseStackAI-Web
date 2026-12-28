import { creditRefusal } from "../../../billing/workflows/accounts/credit-refusal";
import { userFacingBenchmarkFailure } from "./benchmark-failure-message";

export interface BenchmarkRunClientError {
	status: number;
	body: {
		error: string;
		code: string;
		balance?: number;
		required?: number;
	};
}

/** Response body for a run that failed. Credit errors stay specific. */
export function benchmarkRunClientError(err: unknown): BenchmarkRunClientError {
	const noCredits = creditRefusal(err);
	if (noCredits) return { status: 402, body: noCredits };
	const raw = err instanceof Error ? err.message : String(err);
	const failure = userFacingBenchmarkFailure(raw);
	if (failure.code === "insufficient_credits") {
		return {
			status: 402,
			body: {
				error: failure.errorMessage,
				code: "INSUFFICIENT_CREDITS",
			},
		};
	}
	return {
		status: 500,
		body: {
			error: failure.errorMessage,
			code: "INTERNAL_ERROR",
		},
	};
}
