import { describe, expect, it } from "vitest";
import { complianceEffect, complianceProfiles } from "./model-filter";

describe("complianceEffect", () => {
	const profiles = complianceProfiles([undefined, {}, { hipaa: true, dataResidency: ["US", "EU"] }, { hipaa: true, dataResidency: ["EU", "US"] }, { gdpr: true }]);
	const inUse = [
		{ name: "Support reply", model: "A", kind: "chosen" as const, facts: { hipaa: true, dataResidency: ["EU"] } },
		{ name: "Summaries", model: "B", kind: "approved" as const, facts: {} },
	];
	const options = { profiles, regions: ["EU", "US"], inUse };

	it("groups models that list the same things", () => {
		expect(profiles.map((profile) => profile.count)).toEqual([2, 2, 1]);
	});

	it("counts the models that pass and names those in use that would not", () => {
		expect(complianceEffect(options, {})).toEqual({ total: 5, meeting: 5, failing: [] });
		expect(complianceEffect(options, { hipaa: true, dataResidency: ["eu"] })).toMatchObject({
			total: 5,
			meeting: 2,
			failing: [{ name: "Summaries", gaps: ["HIPAA", "data residency eu"] }],
		});
		expect(complianceEffect(options, { soc2: true }).meeting).toBe(0);
	});
});
