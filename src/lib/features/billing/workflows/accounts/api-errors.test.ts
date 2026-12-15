import { describe, expect, it } from "vitest";
import { formatBillingApiError } from "./api-errors";

describe("formatBillingApiError", () => {
	it("explains insufficient billing permission instead of showing Forbidden", () => {
		expect(
			formatBillingApiError(
				{ error: "Forbidden", code: "INSUFFICIENT_PERMISSION" },
				"Failed",
			),
		).toContain("org admin");
	});

	it("preserves upgrade-required messaging from the API", () => {
		expect(
			formatBillingApiError(
				{
					error:
						"Drift add-on is available only on paid plans. Upgrade to Team or Platform.",
					code: "UPGRADE_REQUIRED",
				},
				"Failed",
			),
		).toContain("Upgrade to Team or Platform");
	});
});
