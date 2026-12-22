import { describe, expect, it } from "vitest";
import { estimateRequest, needsEstimate, type WorkloadPlan } from "./workload-plan";

type Profile = NonNullable<WorkloadPlan["profile"]>;
const at = (requestsPerPeriod: number) => ({
	requestsPerPeriod, requestPeriod: "month" as const, inputTokensPerRequest: 1_000, outputTokensPerRequest: 250, daysPerMonth: 30,
});
const profile = (fields: Partial<Profile> = {}): Profile => ({ scope: "team", name: "Team plan", scenarios: { base: at(10_000) }, ...fields });

describe("needsEstimate", () => {
	it("asks when there is no plan, or its volume is still the starting number", () => {
		expect(needsEstimate({ profile: null })).toBe(true);
		expect(needsEstimate({ profile: profile() })).toBe(true);
	});

	it("does not ask once someone has given a volume, even with starting token counts", () => {
		expect(needsEstimate({ profile: profile({ scenarios: { base: at(500) } }) })).toBe(false);
		const sources = { requests: "estimate", inputTokens: "default", outputTokens: "default" } as const;
		expect(needsEstimate({ profile: profile({ sources }) })).toBe(false);
	});
});

describe("estimateRequest", () => {
	const answer = {
		requests: 5_000, inputTokens: 800, outputTokens: 90,
		sources: { requests: "estimate", inputTokens: "measured", outputTokens: "measured" } as const,
	};

	it("saves a plan for the project, never for the team it was read from", () => {
		expect(estimateRequest("p1", { profile: profile({ assumptions: ["Launch in May"] }) }, answer)).toMatchObject({
			scope: "project", projectId: "p1", name: "Team plan", assumptions: ["Launch in May"], sources: answer.sources,
			scenarios: { base: { requestsPerPeriod: 5_000, requestPeriod: "month", inputTokensPerRequest: 800, outputTokensPerRequest: 90 } },
		});
	});

	it("keeps only the ends of a range that the new volume still fits", () => {
		const { scenarios } = estimateRequest("p1", { profile: profile({ scenarios: { low: at(6_000), base: at(10_000), high: at(20_000) } }) }, answer);
		expect(scenarios.low).toBeUndefined();
		expect(scenarios.high).toMatchObject({ requestsPerPeriod: 20_000, inputTokensPerRequest: 800 });
	});
});
