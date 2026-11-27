import { InsufficientCreditsError } from "../../../billing/workflows/accounts/billing.schema";
import { userFacingEvaluationFailure } from "./evaluation-failure-message";

export interface EvaluationRunClientError {
	status: number;
	body: {
		error: string;
		code: string;
		balance?: number;
		required?: number;
	};
}

/** Response body for a run that failed. Credit errors stay specific. */
export function evaluationRunClientError(err: unknown): EvaluationRunClientError {
	if (err instanceof InsufficientCreditsError) {
		return {
			status: 402,
			body: {
				error: err.message,
				code: "INSUFFICIENT_CREDITS",
				balance: err.balance,
				required: err.required,
			},
		};
	}
	const raw = err instanceof Error ? err.message : String(err);
	const failure = userFacingEvaluationFailure(raw);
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
