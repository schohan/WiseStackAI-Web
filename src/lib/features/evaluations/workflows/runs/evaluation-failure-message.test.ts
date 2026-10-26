import { describe, expect, it } from "vitest";
import {
	EVALUATION_INSUFFICIENT_CREDITS_MESSAGE,
	EVALUATION_INTERNAL_FAILURE_MESSAGE,
	isInsufficientCreditsFailure,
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

	it("replaces a provider credit error with a short credit message", () => {
		const failure = userFacingEvaluationFailure(
			"OpenRouter request failed (402): insufficient credits on the provider account",
		);
		expect(failure.code).toBe("insufficient_credits");
		expect(failure.errorMessage).toBe(EVALUATION_INSUFFICIENT_CREDITS_MESSAGE);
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
