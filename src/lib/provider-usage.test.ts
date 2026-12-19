import { describe, expect, it } from "vitest";
import { formatLatency, formatUsd } from "./provider-usage";

describe("answer metrics", () => {
  it("shows latency in ms, then seconds", () => {
    expect([45, 999, 1000, 12345].map(formatLatency)).toEqual(["45 ms", "999 ms", "1.0 s", "12.3 s"]);
  });

  it("keeps two significant digits for tiny costs", () => {
    expect([0, 0.000002, 0.000984, 0.005, 0.0123, 1.5].map(formatUsd)).toEqual([
      "$0", "$0.000002", "$0.00098", "$0.005", "$0.0123", "$1.5000",
    ]);
  });
});
