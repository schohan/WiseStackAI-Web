/** Shown when a run fails for a reason the user can act on by adding credits. */
export const EVALUATION_INSUFFICIENT_CREDITS_MESSAGE =
	"You don't have enough credits to run this evaluation. Add credits and try again.";

/** Shown for every other failure. The underlying detail is logged on the server. */
export const EVALUATION_INTERNAL_FAILURE_MESSAGE =
	"Internal error. Try again later. Contact customer service if the issue persists.";

const CREDIT_PATTERN = /insufficient[_\s-]*credits?|not enough credits/i;
const ORG_CREDIT_MESSAGE = /^insufficient credits\b/i;

export type EvaluationFailureCode = "insufficient_credits" | "internal";

export interface EvaluationFailureMessage {
	code: EvaluationFailureCode;
	/** Safe to store and show in the product. */
	errorMessage: string;
	/** Original detail. Log this; do not return it to the client. */
	logDetail: string;
}

export function isInsufficientCreditsFailure(message: string | null | undefined): boolean {
	if (!message) return false;
	if (message === EVALUATION_INSUFFICIENT_CREDITS_MESSAGE) return true;
	return CREDIT_PATTERN.test(message);
}

/**
 * Turn a backend or provider failure into the text a user should see.
 * Credit problems stay specific. Every other detail is replaced.
 */
export function userFacingEvaluationFailure(
	raw: string | null | undefined,
): EvaluationFailureMessage {
	const detail = (raw ?? "").trim();
	if (isInsufficientCreditsFailure(detail)) {
		return {
			code: "insufficient_credits",
			errorMessage: creditMessageForUser(detail),
			logDetail: detail || "insufficient credits",
		};
	}
	return {
		code: "internal",
		errorMessage: EVALUATION_INTERNAL_FAILURE_MESSAGE,
		logDetail: detail || "evaluation failed",
	};
}

function creditMessageForUser(detail: string): string {
	const singleLine = detail.replace(/\s+/g, " ").trim();
	if (
		singleLine.length > 0 &&
		singleLine.length <= 400 &&
		ORG_CREDIT_MESSAGE.test(singleLine)
	) {
		return singleLine;
	}
	return EVALUATION_INSUFFICIENT_CREDITS_MESSAGE;
}
