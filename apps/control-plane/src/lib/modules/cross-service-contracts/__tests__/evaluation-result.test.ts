import { describe, expect, it } from "vitest";
import { parseEvaluationResult, safeParseEvaluationResult } from "../index";

describe("EvaluationResult", () => {
  it("validates a minimal completed result", () => {
    const out = parseEvaluationResult({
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
    const out = parseEvaluationResult({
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
    const r = safeParseEvaluationResult({
      run_id: "r",
      status: "completed",
      metrics: { tool_accuracy: 1.5 },
    });
    expect(r.success).toBe(false);
  });

  it("rejects status 'queued' (not allowed in final envelope)", () => {
    const r = safeParseEvaluationResult({
      run_id: "r",
      status: "queued",
      metrics: {},
    });
    expect(r.success).toBe(false);
  });

  it("accepts error_details map", () => {
    const out = parseEvaluationResult({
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
