import { describe, expect, it } from "vitest";
import { parseBenchmarkResult, safeParseBenchmarkResult } from "../index";

describe("BenchmarkResult", () => {
  it("validates a minimal completed result", () => {
    const out = parseBenchmarkResult({
      run_id: "r",
      status: "completed",
      metrics: {
        tool_accuracy: 0.92,
        completion_rate: 0.99,
        task_success_rate: 0.85,
      },
    });
    expect(out.status).toBe("completed");
  });

  it("allows custom numeric metrics alongside known ones", () => {
    const out = parseBenchmarkResult({
      run_id: "r",
      status: "completed",
      metrics: {
        tool_accuracy: 1,
        completion_rate: 1,
        task_success_rate: 1,
        custom_score: 7.5,
      },
    });
    expect(out.metrics).toMatchObject({ custom_score: 7.5 });
  });

  it("rejects out-of-range standard metric", () => {
    const r = safeParseBenchmarkResult({
      run_id: "r",
      status: "completed",
      metrics: { tool_accuracy: 1.5 },
    });
    expect(r.success).toBe(false);
  });

  it("rejects status 'queued' (not allowed in final envelope)", () => {
    const r = safeParseBenchmarkResult({
      run_id: "r",
      status: "queued",
      metrics: {},
    });
    expect(r.success).toBe(false);
  });

  it("accepts error_details map", () => {
    const out = parseBenchmarkResult({
      run_id: "r",
      status: "failed",
      metrics: {},
      error_details: {
        model_a: { code: "TIMEOUT", message: "timed out after 30s" },
      },
    });
    expect(out.error_details?.model_a.code).toBe("TIMEOUT");
  });
});
