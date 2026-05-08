import { describe, expect, it } from "vitest";
import {
  ContractValidationError,
  parseEvalRunRequest,
  safeParseEvalRunRequest,
  type EvalRunRequest,
} from "../index";

const valid: EvalRunRequest = {
  run_id: "run_abc",
  dataset: { samples: [{ input: "hi", expected: "ok" }] },
  agent_config: {
    organization_id: "org_1",
    model_id: "model_1",
    provider_id: "openai",
    inference_settings: { temperature: 0.2 },
  },
  eval_config: {
    matching_mode: "ordered",
    timeout_seconds: 30,
    max_retries: 2,
    metrics: ["tool_accuracy", "completion_rate"],
    metadata: { mock_scenario: "success-fast" },
  },
};

describe("EvalRunRequest", () => {
  it("round-trips through JSON", () => {
    const back = parseEvalRunRequest(JSON.parse(JSON.stringify(valid)));
    expect(back).toEqual(valid);
  });

  it("accepts the minimum required shape", () => {
    expect(() =>
      parseEvalRunRequest({
        run_id: "r1",
        dataset: {},
        agent_config: {
          organization_id: "o",
          model_id: "m",
          provider_id: "p",
        },
      }),
    ).not.toThrow();
  });

  it("rejects missing run_id", () => {
    const r = safeParseEvalRunRequest({ ...valid, run_id: undefined });
    expect(r.success).toBe(false);
  });

  it("rejects empty run_id", () => {
    const r = safeParseEvalRunRequest({ ...valid, run_id: "" });
    expect(r.success).toBe(false);
  });

  it("rejects unknown top-level keys (strict)", () => {
    const r = safeParseEvalRunRequest({ ...valid, mystery: 1 });
    expect(r.success).toBe(false);
  });

  it("rejects bad matching_mode", () => {
    const r = safeParseEvalRunRequest({
      ...valid,
      eval_config: { ...valid.eval_config, matching_mode: "fuzzy" },
    });
    expect(r.success).toBe(false);
  });

  it("rejects negative max_retries", () => {
    const r = safeParseEvalRunRequest({
      ...valid,
      eval_config: { ...valid.eval_config, max_retries: -1 },
    });
    expect(r.success).toBe(false);
  });

  it("throws ContractValidationError with helpful path", () => {
    try {
      parseEvalRunRequest({ run_id: "x", dataset: {}, agent_config: { model_id: "m" } });
      expect.fail("should throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ContractValidationError);
      expect((err as ContractValidationError).contract).toBe("EvalRunRequest");
      expect((err as ContractValidationError).issues.length).toBeGreaterThan(0);
    }
  });

  it("preserves unknown keys inside agent_config (passthrough)", () => {
    const result = parseEvalRunRequest({
      ...valid,
      agent_config: { ...valid.agent_config, custom_field: "hello" },
    });
    expect(result.agent_config).toMatchObject({ custom_field: "hello" });
  });
});
