import { describe, expect, it } from "vitest";
import {
	PROVIDER_ACCOUNT_LIMIT_MESSAGE,
	customerFacingProviderError,
	isProviderAccountLimitFailure,
} from "./provider-account-failure";

describe("customerFacingProviderError", () => {
	it("replaces an OpenRouter token limit with the application message", () => {
		const raw =
			"This request requires more credits, or fewer max_tokens. You requested up to 65536 tokens, but can only afford 2405. To increase, visit https://openrouter.ai/workspaces/default/keys/abc and adjust the key's monthly limit";
		expect(customerFacingProviderError(raw)).toBe(PROVIDER_ACCOUNT_LIMIT_MESSAGE);
		expect(customerFacingProviderError(raw)).not.toContain("openrouter.ai");
		expect(isProviderAccountLimitFailure(PROVIDER_ACCOUNT_LIMIT_MESSAGE)).toBe(true);
	});

	it("keeps the customer's own credit message", () => {
		const raw =
			"Insufficient credits for Acme: balance 0, required 12. Please top up or upgrade your plan.";
		expect(customerFacingProviderError(raw)).toBe(raw);
		expect(isProviderAccountLimitFailure(raw)).toBe(false);
	});

	it("leaves unrelated model failures unchanged", () => {
		expect(customerFacingProviderError("1 of 1 models failed")).toBe("1 of 1 models failed");
		expect(customerFacingProviderError(undefined)).toBeUndefined();
	});
});
