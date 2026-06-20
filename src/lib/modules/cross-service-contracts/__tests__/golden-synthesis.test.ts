import { describe, expect, it } from "vitest";
import { parseGoldenSynthesisRequest } from "../golden-synthesis-request";
import { parseGoldenSynthesisResult } from "../golden-synthesis-result";
import { parseGoldenSynthesisStatus } from "../golden-synthesis-status";

describe("golden synthesis contracts", () => {
  it("parses a valid synthesis request", () => {
    const req = parseGoldenSynthesisRequest({
      job_id: "job_1",
      organization_id: "org_1",
      mode: "from_contexts",
      provider: "deepeval",
      contexts: [["The Earth revolves around the Sun."]],
      options: { max_goldens_per_context: 2, include_expected_output: true },
    });
    expect(req.job_id).toBe("job_1");
    expect(req.mode).toBe("from_contexts");
  });

  it("parses synthesis status", () => {
    const status = parseGoldenSynthesisStatus({
      job_id: "job_1",
      status: "generating",
      progress: 0.5,
    });
    expect(status.status).toBe("generating");
  });

  it("parses synthesis result", () => {
    const result = parseGoldenSynthesisResult({
      job_id: "job_1",
      status: "ready_for_review",
      draft_samples: [
        {
          input: "Q?",
          expected_output: "A.",
          context: ["ctx"],
        },
      ],
    });
    expect(result.draft_samples).toHaveLength(1);
  });
});
