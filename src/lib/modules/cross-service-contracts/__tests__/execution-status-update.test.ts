import { describe, expect, it } from "vitest";
import {
  parseExecutionStatusUpdate,
  safeParseExecutionStatusUpdate,
} from "../index";

describe("ExecutionStatusUpdate", () => {
  it("accepts a minimal update", () => {
    expect(() =>
      parseExecutionStatusUpdate({ run_id: "r", status: "queued" }),
    ).not.toThrow();
  });

  it("accepts a full update", () => {
    const out = parseExecutionStatusUpdate({
      run_id: "r",
      status: "running",
      progress: 0.42,
      message: "step 21/50",
      timestamp: "2026-05-07T19:30:00Z",
    });
    expect(out.progress).toBe(0.42);
  });

  it("rejects unknown status", () => {
    const r = safeParseExecutionStatusUpdate({ run_id: "r", status: "paused" });
    expect(r.success).toBe(false);
  });

  it("rejects progress > 1", () => {
    const r = safeParseExecutionStatusUpdate({
      run_id: "r",
      status: "running",
      progress: 1.5,
    });
    expect(r.success).toBe(false);
  });

  it("rejects extra keys (strict envelope)", () => {
    const r = safeParseExecutionStatusUpdate({
      run_id: "r",
      status: "running",
      extra: "nope",
    });
    expect(r.success).toBe(false);
  });
});
