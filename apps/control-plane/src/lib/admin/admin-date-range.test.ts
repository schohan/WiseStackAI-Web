import { describe, expect, it } from "vitest";
import { parseAdminDateBound, timestampInAdminDateRange } from "./admin-date-range";

describe("timestampInAdminDateRange", () => {
  it("includes timestamps on the from and to calendar days", () => {
    expect(
      timestampInAdminDateRange(
        "2024-06-01T00:00:00.000Z",
        "2024-06-01",
        "2024-06-02",
      ),
    ).toBe(true);
    expect(
      timestampInAdminDateRange(
        "2024-06-02T23:59:59.000Z",
        "2024-06-01",
        "2024-06-02",
      ),
    ).toBe(true);
  });

  it("excludes the day before from and the day after to", () => {
    expect(
      timestampInAdminDateRange("2024-05-31T23:00:00.000Z", "2024-06-01", undefined),
    ).toBe(false);
    expect(
      timestampInAdminDateRange("2024-06-03T00:00:00.000Z", undefined, "2024-06-02"),
    ).toBe(false);
  });

  it("parses a UTC end bound at the end of the day", () => {
    const end = parseAdminDateBound("2024-06-02", "end");
    expect(end?.toISOString()).toBe("2024-06-02T23:59:59.999Z");
  });
});
