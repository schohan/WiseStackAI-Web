import { describe, expect, it } from "vitest";
import { runCostLabel, scheduleOverdue, type DriftScheduleView } from "./drift-schedule";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const plan = (overrides: Partial<DriftScheduleView>): DriftScheduleView => ({
	paused: false, schedule: "daily", lastRunAt: null, since: "2026-12-01T00:00:00Z", ...overrides,
});

describe("scheduleOverdue", () => {
	it("waits a full interval and some slack after the last run", () => {
		expect(scheduleOverdue(plan({ lastRunAt: "2026-12-18T10:00:00Z" }), NOW)).toBe(false);
		expect(scheduleOverdue(plan({ lastRunAt: "2026-12-17T10:00:00Z" }), NOW)).toBe(true);
		expect(scheduleOverdue(plan({ schedule: "weekly", lastRunAt: "2026-12-13T10:00:00Z" }), NOW)).toBe(false);
	});
	it("expects the first run soon after the schedule starts", () => {
		expect(scheduleOverdue(plan({ since: "2026-12-19T06:00:00Z" }), NOW)).toBe(false);
		expect(scheduleOverdue(plan({}), NOW)).toBe(true);
	});
	it("is never late while paused", () => {
		expect(scheduleOverdue(plan({ paused: true }), NOW)).toBe(false);
	});
});

it("says what one run costs", () => {
	expect(runCostLabel(0, 1)).toBe("no paid checks on");
	expect(runCostLabel(1, 1)).toBe("1 answer check, 1 credit per run");
	expect(runCostLabel(3, 2)).toBe("3 answer checks, 6 credits per run");
});
