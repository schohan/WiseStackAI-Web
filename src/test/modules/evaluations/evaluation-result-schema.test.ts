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

  it("accepts structured case input and null usage fields from a completed job", () => {
    const parsed = EvalJobResultsResponseSchema.parse({
      job_id: "6aea5d997a35d2ea74182b69",
      status: "completed",
      summary: {
        model_results: [{
          model_id: "model-1",
          scores: { accuracy: 0.5 },
          rank: 1,
        }],
      },
      results: [{
        model_id: "model-1",
        sample_index: 0,
        run_index: 0,
        input: {
          query: "Can I carry over more than five PTO days?",
          retrieved_contexts: [{ id: "pto-v5", source: "PTO Policy", content: "Up to 5 days." }],
        },
        expected_output: "",
        actual_output: "Unused PTO carries over up to 5 days.",
        scores: { accuracy: 1, faithfulness: null },
        metadata: {
          latency_ms: 120,
          token_count: null,
          cost: null,
          prompt_tokens: null,
          completion_tokens: 40,
        },
      }],
    });

    expect(parsed.results[0]?.input).toContain("Can I carry over more than five PTO days?");
    expect(parsed.results[0]?.input).toContain("retrieved_contexts");
    expect(parsed.results[0]?.scores).toEqual({ accuracy: 1 });
    expect(parsed.results[0]?.metadata).toMatchObject({
      latency_ms: 120,
      token_count: 40,
      cost: 0,
      completion_tokens: 40,
    });
    expect(parsed.results[0]?.metadata.prompt_tokens).toBeUndefined();
  });
});
