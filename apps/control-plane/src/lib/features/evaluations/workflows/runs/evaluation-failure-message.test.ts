import { describe, expect, it } from "vitest";
import {
	classifyEvaluationFailure,
	EVALUATION_INSUFFICIENT_CREDITS_MESSAGE,
	EVALUATION_INTERNAL_FAILURE_MESSAGE,
	isInsufficientCreditsFailure,
	sanitizeFailureDetail,
	userFacingEvaluationFailure,
} from "./evaluation-failure-message";

describe("userFacingEvaluationFailure", () => {
	it("keeps an organization credit message", () => {
		const raw =
			"Insufficient credits for Acme: balance 0, required 12. Please top up or upgrade your plan.";
		const failure = userFacingEvaluationFailure(raw);
		expect(failure.code).toBe("insufficient_credits");
		expect(failure.errorMessage).toBe(raw);
		expect(failure.logDetail).toBe(raw);
	});

	it("treats a provider credit error as an application issue", () => {
		const failure = userFacingEvaluationFailure(
			"OpenRouter request failed (402): insufficient credits on the provider account",
		);
		expect(failure.code).toBe("internal");
		expect(failure.errorMessage).toContain("not a problem with your billing");
		expect(failure.errorMessage).toContain("customer service");
		expect(failure.errorMessage).not.toContain("OpenRouter");
		expect(isInsufficientCreditsFailure(failure.errorMessage)).toBe(false);
		expect(failure.logDetail).toContain("provider account");
	});

	it("hides internal failures", () => {
		const failure = userFacingEvaluationFailure(
			"arcee-ai/trinity-mini is no longer available on OpenRouter",
		);
		expect(failure.code).toBe("internal");
		expect(failure.errorMessage).toBe(EVALUATION_INTERNAL_FAILURE_MESSAGE);
		expect(failure.errorMessage).not.toContain("OpenRouter");
		expect(failure.logDetail).toContain("trinity-mini");
	});

	it("uses the internal message when no detail is available", () => {
		const failure = userFacingEvaluationFailure("  ");
		expect(failure.errorMessage).toBe(EVALUATION_INTERNAL_FAILURE_MESSAGE);
		expect(isInsufficientCreditsFailure(failure.errorMessage)).toBe(false);
	});
});

describe("classifyEvaluationFailure", () => {
	it("keeps credits specific and records the operator code", () => {
		const failure = classifyEvaluationFailure(
			"Insufficient credits for Acme: balance 0, required 12.",
			"submit",
		);
		expect(failure.operatorCode).toBe("insufficient_credits");
		expect(failure.errorMessage).toContain("Insufficient credits");
	});

	it("codes a missing execution job without showing that text to the customer", () => {
		const failure = classifyEvaluationFailure("backend job not found", "sync");
		expect(failure.operatorCode).toBe("execution_job_missing");
		expect(failure.errorMessage).toBe(EVALUATION_INTERNAL_FAILURE_MESSAGE);
		expect(failure.failureDetail).toBe("backend job not found");
	});

	it("codes submit, callback, and result persistence separately", () => {
		expect(classifyEvaluationFailure("provider down", "submit").operatorCode).toBe(
			"submit_failed",
		);
		expect(classifyEvaluationFailure("provider down", "status_callback").operatorCode).toBe(
			"execution_failed",
		);
		expect(classifyEvaluationFailure("provider down", "result_persist").operatorCode).toBe(
			"result_persist_failed",
		);
	});

	it("redacts credentials and caps the operator detail", () => {
		const detail = sanitizeFailureDetail(
			`request failed api_key=sk-live-secret-value Bearer abcdefghijklmnop ${"x".repeat(600)}`,
		);
		expect(detail).not.toContain("sk-live");
		expect(detail).not.toContain("abcdefghijklmnop");
		expect(detail.length).toBeLessThanOrEqual(500);
	});
});
