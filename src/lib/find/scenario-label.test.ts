import { describe, expect, it } from "vitest";
import { scenarioLabel } from "./scenario-label";

describe("scenarioLabel", () => {
	it("shows the catalog title, the id when the catalog lost it, and a fallback when unset", () => {
		expect(scenarioLabel("PII_DETECTION")).toBe("PII Detection");
		expect(scenarioLabel("RETIRED_ONE")).toBe("RETIRED_ONE");
		expect(scenarioLabel(null)).toBe("General");
		expect(scenarioLabel(undefined, "No scenario")).toBe("No scenario");
	});
});
