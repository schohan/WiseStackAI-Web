import { describe, expect, it } from "vitest";
import { parseModelMatcherRunRequest } from "../model-matcher-run-request";
import { parseModelMatcherRunResult } from "../model-matcher-run-result";
import { parseModelMatcherRunStatus } from "../model-matcher-run-status";

describe("trial run contracts", () => {
  it("parses a valid trial request", () => {
    const req = parseModelMatcherRunRequest({
      job_id: "job_1",
      organization_id: "org_1",
      prompt: "Hello",
      models: [{ inference_id: "acme/chat", display_name: "Chat" }],
    });
    expect(req.job_id).toBe("job_1");
    expect(req.models[0]?.inference_id).toBe("acme/chat");
  });

  it("parses trial status", () => {
    const status = parseModelMatcherRunStatus({
      job_id: "job_1",
      status: "running",
      progress: 0.4,
    });
    expect(status.status).toBe("running");
  });

  it("parses trial result", () => {
    const result = parseModelMatcherRunResult({
      job_id: "job_1",
      status: "completed",
      outputs: [{ inference_id: "acme/chat", text: "Hi" }],
    });
    expect(result.outputs[0]?.text).toBe("Hi");
  });

  it("keeps provider usage on a trial result", () => {
    const result = parseModelMatcherRunResult({
      job_id: "job_1",
      status: "completed",
      outputs: [
        {
          inference_id: "acme/chat",
          text: "Hi",
          token_count: 14,
          usage: {
            prompt_tokens: 6,
            completion_tokens: 8,
            total_tokens: 14,
            finish_reason: "stop",
            cost_usd: 0.00002,
          },
        },
      ],
    });
    expect(result.outputs[0]?.usage?.prompt_tokens).toBe(6);
    expect(result.outputs[0]?.usage?.finish_reason).toBe("stop");
  });
});
