import { describe, expect, it } from "vitest";
import { EvalJobResultsResponseSchema } from "../../../lib/modules/evaluation-backend-client/evaluation-backend.schema.js";

describe("evaluation result callback schema", () => {
  it("accepts per-case attempt state and evaluator evidence", () => {
    const parsed = EvalJobResultsResponseSchema.parse({
      job_id: "run-1",
      status: "completed",
      summary: { model_results: [] },
      results: [{
        model_id: "model-1",
        sample_index: 0,
        run_index: 0,
        case_id: "case-1",
        case_kind: "agent",
        tags: ["regression"],
        case_metadata: { suite: "release" },
        attempt: 2,
        attempt_state: "failed",
        attempt_error: { code: "timeout", message: "Provider timed out" },
        evaluator_evidence: { expected_tool: "lookup_order" },
        input: "Where is my order?",
        expected_output: "Order status",
        actual_output: "",
        scores: {},
        metadata: { latency_ms: 100, token_count: 0, cost: 0 },
      }],
    });

    expect(parsed.results[0]).toMatchObject({
      case_id: "case-1",
      attempt: 2,
      attempt_state: "failed",
      evaluator_evidence: { expected_tool: "lookup_order" },
    });
  });
});
