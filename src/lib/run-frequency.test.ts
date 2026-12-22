import { describe, expect, it } from "vitest";
import {
	allowedFrequencies,
	effectiveLimit,
	heldBackNote,
	isFasterThan,
	limitNote,
	nextRunAt,
	scheduleCostLabel,
	strictest,
} from "./run-frequency";
import { answerCheckCostLabel, answerCheckSchedule } from "./prompt-watch-api";

describe("run limits", () => {
	it("allows the limit itself and anything slower", () => {
		expect(allowedFrequencies("hourly")).toEqual(["hourly", "two_hourly", "four_hourly", "eight_hourly", "twelve_hourly", "daily", "weekly", "monthly"]);
		expect(allowedFrequencies("quarter_hourly")).toHaveLength(10);
		expect(isFasterThan("half_hourly", "hourly")).toBe(true);
		expect(isFasterThan("hourly", "hourly")).toBe(false);
		expect(strictest("half_hourly", "hourly")).toBe("hourly");
		expect(strictest("daily", "hourly")).toBe("daily");
	});

	it("applies the stricter of the platform's and the organization's, and says whose it is", () => {
		expect(effectiveLimit("daily", null)).toEqual({ fastest: "daily", setBy: "platform" });
		expect(effectiveLimit("daily", "weekly")).toEqual({ fastest: "weekly", setBy: "organization" });
		expect(effectiveLimit("daily", "hourly")).toEqual({ fastest: "daily", setBy: "platform" });
		expect(effectiveLimit("daily", "daily").setBy).toBe("platform");
		expect(limitNote({ fastest: "weekly", setBy: "organization" })).toBe("The fastest your organization allows is every week.");
	});

	it("explains a choice the limit holds back", () => {
		const limit = { fastest: "weekly", setBy: "organization" } as const;
		expect(heldBackNote("daily", limit)).toBe("Runs every week, the fastest your organization allows. Chosen: every day.");
		expect(heldBackNote("weekly", limit)).toBeNull();
		expect(nextRunAt("2026-12-01T00:00:00Z", "daily", "weekly").toISOString()).toBe("2026-12-08T00:00:00.000Z");
	});

	it("says what a schedule costs", () => {
		expect(scheduleCostLabel(1, "daily", "check")).toBe("1 credit per check, about 30 a month");
		expect(scheduleCostLabel(1, "quarter_hourly", "check")).toBe("1 credit per check, about 2,880 a month");
		expect(scheduleCostLabel(20, "weekly")).toBe("20 credits per run, about 80 a month");
	});
});

describe("answer check schedule", () => {
	const access = { limit: { fastest: "daily", setBy: "platform" }, orgSchedule: "weekly", creditsPerCheck: 1 } as const;
	const watch = (frequency: "hourly" | "daily" | null, enabled = true) => ({ enabled, frequency, lastScheduledAt: null });

	it("follows the organization's schedule until the watch has its own", () => {
		expect(answerCheckSchedule(watch(null), access)).toEqual({ frequency: "weekly", nextAt: null, heldBack: null });
		expect(answerCheckSchedule(watch("daily"), access).frequency).toBe("daily");
		expect(answerCheckSchedule(watch("hourly"), access)).toMatchObject({ frequency: "daily", heldBack: expect.stringContaining("every hour") });
	});

	it("adds up what the checks cost at the pace they really run", () => {
		expect(answerCheckCostLabel([watch("daily", false), null], access)).toBe("no paid checks on");
		expect(answerCheckCostLabel([watch("hourly"), watch(null)], access)).toBe("2 answer checks, about 34 credits a month");
	});
});
