import { describe, expect, it } from "vitest";
import { MISSING_TEAM_ID_FILTER } from "./backfill-team-scoped-data";

describe("MISSING_TEAM_ID_FILTER", () => {
	it("matches null and missing teamId", () => {
		expect(MISSING_TEAM_ID_FILTER.$or).toEqual([
			{ teamId: null },
			{ teamId: { $exists: false } },
		]);
	});
});

describe("backfill team filter semantics", () => {
	const matches = (doc: { teamId?: unknown }) =>
		MISSING_TEAM_ID_FILTER.$or.some((clause) => {
			if ("teamId" in clause && clause.teamId === null) {
				return doc.teamId === null || doc.teamId === undefined;
			}
			if (
				"teamId" in clause &&
				typeof clause.teamId === "object" &&
				clause.teamId &&
				"$exists" in clause.teamId &&
				clause.teamId.$exists === false
			) {
				return doc.teamId === undefined;
			}
			return false;
		});

	it("matches documents with teamId null", () => {
		expect(matches({ teamId: null })).toBe(true);
	});

	it("matches documents without teamId field", () => {
		expect(matches({})).toBe(true);
	});

	it("does not match documents with a teamId", () => {
		expect(matches({ teamId: "abc" })).toBe(false);
	});
});
