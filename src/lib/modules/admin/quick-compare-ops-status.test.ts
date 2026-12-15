import { describe, expect, it } from "vitest";
import { QUICK_COMPARE_PARTIAL_STATUS, quickCompareOpsStatus } from "./quick-compare-ops-status";

function output(text?: string, error?: string) {
  return { text, error };
}

describe("quickCompareOpsStatus", () => {
  it("keeps a fully successful match as completed", () => {
    expect(
      quickCompareOpsStatus({
        status: "completed",
        modelCount: 2,
        outputs: [output("alpha"), output("beta")],
        errorMessage: null,
      }),
    ).toBe("completed");
  });

  it("labels a completed match with some model failures as completed(partial)", () => {
    expect(
      quickCompareOpsStatus({
        status: "completed",
        modelCount: 8,
        outputs: [
          output("ok"),
          output("ok"),
          output("ok"),
          output("ok"),
          output(undefined, "timeout"),
          output(undefined, "timeout"),
          output(undefined, "timeout"),
          output(undefined, "timeout"),
        ],
        errorMessage: "4 of 8 models failed",
      }),
    ).toBe(QUICK_COMPARE_PARTIAL_STATUS);
  });

  it("uses the stored failure message when outputs are missing", () => {
    expect(
      quickCompareOpsStatus({
        status: "completed",
        modelCount: 8,
        outputs: [],
        errorMessage: "4 of 8 models failed",
      }),
    ).toBe(QUICK_COMPARE_PARTIAL_STATUS);
  });

  it("leaves failed, running, and fully failed completed jobs unchanged", () => {
    expect(
      quickCompareOpsStatus({
        status: "failed",
        modelCount: 2,
        outputs: [output(undefined, "nope"), output(undefined, "nope")],
        errorMessage: "2 of 2 models failed",
      }),
    ).toBe("failed");
    expect(
      quickCompareOpsStatus({
        status: "running",
        modelCount: 2,
        outputs: [],
      }),
    ).toBe("running");
    expect(
      quickCompareOpsStatus({
        status: "completed",
        modelCount: 2,
        outputs: [output(undefined, "nope"), output(undefined, "nope")],
        errorMessage: "2 of 2 models failed",
      }),
    ).toBe("completed");
  });
});
