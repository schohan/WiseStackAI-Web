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

  it("accepts output modalities and generated media", () => {
    const req = parseModelMatcherRunRequest({
      job_id: "job_1",
      organization_id: "org_1",
      prompt: "A fox in the snow",
      models: [{ inference_id: "bytedance/seedance-2.0-fast", output_modalities: ["video"] }],
    });
    expect(req.models[0]?.output_modalities).toEqual(["video"]);

    const result = parseModelMatcherRunResult({
      job_id: "job_1",
      status: "completed",
      outputs: [
        {
          inference_id: "bytedance/seedance-2.0-fast",
          text: "Mock video",
          assets: [
            {
              kind: "video",
              url: "data:video/mp4;base64,AAAA",
              mime_type: "video/mp4",
              alt: "A fox in the snow",
              poster_url: "data:image/svg+xml,abc",
            },
          ],
        },
      ],
    });
    expect(result.outputs[0]?.assets?.[0]?.kind).toBe("video");
    expect(result.outputs[0]?.assets?.[0]?.poster_url).toBe("data:image/svg+xml,abc");
  });
});
