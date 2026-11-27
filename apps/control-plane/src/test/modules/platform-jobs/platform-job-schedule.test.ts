import { describe, expect, it } from "vitest";
import {
  computeNextRunAt,
  parsePlatformJobSchedule,
} from "../../../lib/modules/platform-jobs/platform-job-schedule";
import { PlatformJobValidationError } from "../../../lib/modules/platform-jobs/platform-job.schema";

describe("platform job schedule", () => {
  it("rejects a missing schedule", () => {
    expect(() => parsePlatformJobSchedule(undefined)).toThrow(PlatformJobValidationError);
    expect(() => parsePlatformJobSchedule(undefined)).toThrow(/schedule is required/i);
  });

  it("accepts hourly with only a minute", () => {
    expect(parsePlatformJobSchedule({ cadence: "hourly", minuteUtc: 15 })).toEqual({
      cadence: "hourly",
      minuteUtc: 15,
      hourUtc: 0,
      weekdayUtc: 0,
    });
  });

  it("computes the next hourly slot in UTC", () => {
    const schedule = parsePlatformJobSchedule({ cadence: "hourly", minuteUtc: 15 });
    expect(computeNextRunAt(schedule, new Date("2026-01-15T10:14:00.000Z")).toISOString())
      .toBe("2026-01-15T10:15:00.000Z");
    expect(computeNextRunAt(schedule, new Date("2026-01-15T10:15:00.000Z")).toISOString())
      .toBe("2026-01-15T11:15:00.000Z");
  });

  it("rolls an hourly slot past midnight UTC", () => {
    const schedule = parsePlatformJobSchedule({ cadence: "hourly", minuteUtc: 0 });
    expect(computeNextRunAt(schedule, new Date("2026-01-15T23:30:00.000Z")).toISOString())
      .toBe("2026-01-16T00:00:00.000Z");
  });

  it("computes the next daily slot in UTC", () => {
    const schedule = parsePlatformJobSchedule({
      cadence: "daily",
      hourUtc: 2,
      minuteUtc: 15,
    });
    expect(computeNextRunAt(schedule, new Date("2026-01-15T01:00:00.000Z")).toISOString())
      .toBe("2026-01-15T02:15:00.000Z");
    expect(computeNextRunAt(schedule, new Date("2026-01-15T03:00:00.000Z")).toISOString())
      .toBe("2026-01-16T02:15:00.000Z");
  });

  it("computes the next weekly slot in UTC", () => {
    const schedule = parsePlatformJobSchedule({
      cadence: "weekly",
      weekdayUtc: 1,
      hourUtc: 9,
      minuteUtc: 0,
    });
    expect(computeNextRunAt(schedule, new Date("2026-01-15T12:00:00.000Z")).toISOString())
      .toBe("2026-01-19T09:00:00.000Z");
    expect(computeNextRunAt(schedule, new Date("2026-01-19T08:00:00.000Z")).toISOString())
      .toBe("2026-01-19T09:00:00.000Z");
    expect(computeNextRunAt(schedule, new Date("2026-01-19T09:00:00.000Z")).toISOString())
      .toBe("2026-01-26T09:00:00.000Z");
  });
});
