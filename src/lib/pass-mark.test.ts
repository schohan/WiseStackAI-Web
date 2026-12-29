import { describe, expect, it } from "vitest";
import { isPassMark, resolvePassMark } from "./pass-mark";

describe("resolvePassMark", () => {
	it("takes the project's mark, then the organization's, then 65%", () => {
		expect(resolvePassMark({ project: 80, organization: 70 })).toEqual({ percent: 80, source: "project" });
		expect(resolvePassMark({ project: null, organization: 70 })).toEqual({ percent: 70, source: "organization" });
		expect(resolvePassMark({ project: null, organization: null })).toEqual({ percent: 65, source: "default" });
	});
});

describe("isPassMark", () => {
	it("accepts whole percentages from 1 to 100 only", () => {
		expect([1, 65, 100].every(isPassMark)).toBe(true);
		expect([0, 101, 65.5, Number.NaN, "65", null, undefined].some(isPassMark)).toBe(false);
	});
});
