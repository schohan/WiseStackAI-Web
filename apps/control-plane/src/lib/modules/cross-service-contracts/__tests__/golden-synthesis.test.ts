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

  it("parses the execution plane's queued and completed status payloads", () => {
    const base = {
      job_id: "job_1",
      started_at: "2026-11-23T00:10:38Z",
      error_message: null,
    };
    expect(parseGoldenSynthesisStatus({
      ...base,
      status: "queued",
      progress: 0,
      message: null,
      completed_at: null,
    })).toMatchObject({ status: "queued", completed_at: undefined });
    expect(parseGoldenSynthesisStatus({
      ...base,
      status: "ready_for_review",
      progress: 1,
      message: "Done",
      completed_at: "2026-11-23T00:10:39Z",
    })).toMatchObject({ status: "ready_for_review", error_message: undefined });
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
          source_file: null,
        },
        { input: "Q2?", expected_output: "A2.", context: null, source_file: null },
      ],
    });
    expect(result.draft_samples).toHaveLength(2);
    expect(result.draft_samples[1]).toMatchObject({ context: undefined, source_file: undefined });
  });
});
