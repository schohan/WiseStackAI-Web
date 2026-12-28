import { describe, expect, it } from "vitest";
import { creditLevel } from "./credit-level";

describe("creditLevel", () => {
	it.each([
		["free", 251, "ok"],
		["free", 250, "low"],
		["free", 101, "low"],
		["free", 100, "very_low"],
		["free", 1, "very_low"],
		["free", 0, "out"],
		["free", -5, "out"],
		["starter", 2_501, "ok"],
		["starter", 2_500, "low"],
		["starter", 1_000, "very_low"],
		["growth", 12_500, "low"],
		["enterprise", 250, "low"],
	])("%s with %i credits is %s", (plan, balance, level) => {
		expect(creditLevel(balance, plan)).toBe(level);
	});
});
