import { isProviderAccountLimitFailure, PROVIDER_ACCOUNT_LIMIT_MESSAGE } from "../../../../shared/provider-account-failure";

/** Shown when a run fails for a reason the user can act on by adding credits. */
export const BENCHMARK_INSUFFICIENT_CREDITS_MESSAGE =
	"You don't have enough credits to run this benchmark. Add credits and try again.";

/** Shown for every other failure. The underlying detail is logged on the server. */
export const BENCHMARK_INTERNAL_FAILURE_MESSAGE =
	"Internal error. Try again later. Contact customer service if the issue persists.";

const CREDIT_PATTERN = /insufficient[_\s-]*credits?|not enough credits|monthly credit limit reached/i;
const ORG_CREDIT_MESSAGE = /^(insufficient credits|monthly credit limit reached)\b/i;
const JOB_MISSING_PATTERN =
	/backend job not found|execution job (?:not found|missing)|job not found|\bnot_found\b/i;
const PROVIDER_DATA_POLICY_PATTERN = /guardrail restrictions and data policy|ZDR violation \(guardrail\)/i;
const MODEL_UNAVAILABLE_PATTERN = /no longer available on OpenRouter|no provider serves this model/i;
const FAILURE_DETAIL_MAX = 500;
const CREDENTIAL_PATTERNS: RegExp[] = [
	/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}\b/g,
	/\bBearer\s+[A-Za-z0-9._+\-/=]{8,}/gi,
	/\b(?:api[_-]?key|token|secret|password)\b\s*[:=]\s*["']?[^\s"',]{6,}/gi,
];

export const BENCHMARK_OPERATOR_FAILURE_CODES = [
	"insufficient_credits",
	"execution_job_missing",
	"execution_failed",
	"submit_failed",
	"result_persist_failed",
	"internal",
] as const;

export type BenchmarkFailureCode = "insufficient_credits" | "internal";
export type BenchmarkOperatorFailureCode =
	(typeof BENCHMARK_OPERATOR_FAILURE_CODES)[number];
export type BenchmarkFailureSource =
	| "submit"
	| "worker"
	| "status_callback"
	| "sync"
	| "result_persist";

export interface BenchmarkFailureMessage {
	code: BenchmarkFailureCode;
	/** Safe to store and show in the product. */
	errorMessage: string;
	/** Original detail. Log this; do not return it to the client. */
	logDetail: string;
}

export interface ClassifiedBenchmarkFailure extends BenchmarkFailureMessage {
	/** Stable operator code. Admin only. */
	operatorCode: BenchmarkOperatorFailureCode;
	/** Truncated, redacted original text. Admin only. */
	failureDetail: string;
}

export function isInsufficientCreditsFailure(message: string | null | undefined): boolean {
	if (!message) return false;
	if (isProviderAccountLimitFailure(message)) return false;
	if (message === BENCHMARK_INSUFFICIENT_CREDITS_MESSAGE) return true;
	return CREDIT_PATTERN.test(message);
}

export function benchmarkModelAvailabilityMessage(detail: string): string | undefined {
	const blocked = PROVIDER_DATA_POLICY_PATTERN.test(detail);
	const unavailable = MODEL_UNAVAILABLE_PATTERN.test(detail);
	if (blocked && unavailable) {
		return "Some selected models are unavailable or blocked by the provider's data policy. Choose available models that meet the policy and run the benchmark again.";
	}
	if (blocked) {
		return "The provider's data policy blocked a selected model. Choose a model with an eligible endpoint and run the benchmark again.";
	}
	if (unavailable) {
		return "A selected model is no longer available. Choose a different model and run the benchmark again.";
	}
}

/**
 * Turn a backend or provider failure into the text a user should see.
 * Show actionable messages for recognized failures.
 */
export function userFacingBenchmarkFailure(
	raw: string | null | undefined,
): BenchmarkFailureMessage {
	const detail = (raw ?? "").trim();
	if (isProviderAccountLimitFailure(detail)) {
		return {
			code: "internal",
			errorMessage: PROVIDER_ACCOUNT_LIMIT_MESSAGE,
			logDetail: detail || "provider account limit",
		};
	}
	if (isInsufficientCreditsFailure(detail)) {
		return {
			code: "insufficient_credits",
			errorMessage: creditMessageForUser(detail),
			logDetail: detail || "insufficient credits",
		};
	}
	return {
		code: "internal",
		errorMessage: benchmarkModelAvailabilityMessage(detail) ?? BENCHMARK_INTERNAL_FAILURE_MESSAGE,
		logDetail: detail || "benchmark failed",
	};
}

/**
 * Classify a failure for storage. Customer text stays on `errorMessage`.
 * `operatorCode` and `failureDetail` are for support and must not be returned
 * from org or project APIs.
 */
export function classifyBenchmarkFailure(
	raw: string | null | undefined,
	source: BenchmarkFailureSource,
): ClassifiedBenchmarkFailure {
	const facing = userFacingBenchmarkFailure(raw);
	const detail = (raw ?? "").trim();
	return {
		...facing,
		operatorCode: operatorCodeFor(facing.code, detail, source),
		failureDetail: sanitizeFailureDetail(facing.logDetail),
	};
}

export function sanitizeFailureDetail(raw: string): string {
	let text = raw.replace(/\s+/g, " ").trim();
	for (const pattern of CREDENTIAL_PATTERNS) {
		text = text.replace(pattern, "[redacted]");
	}
	if (text.length > FAILURE_DETAIL_MAX) {
		text = `${text.slice(0, FAILURE_DETAIL_MAX - 1)}…`;
	}
	return text || "benchmark failed";
}

function operatorCodeFor(
	customerCode: BenchmarkFailureCode,
	detail: string,
	source: BenchmarkFailureSource,
): BenchmarkOperatorFailureCode {
	if (customerCode === "insufficient_credits") return "insufficient_credits";
	if (JOB_MISSING_PATTERN.test(detail)) return "execution_job_missing";
	if (source === "submit") return "submit_failed";
	if (source === "result_persist") return "result_persist_failed";
	if (source === "worker" || source === "status_callback" || source === "sync") return "execution_failed";
	return "internal";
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
	return BENCHMARK_INSUFFICIENT_CREDITS_MESSAGE;
}
