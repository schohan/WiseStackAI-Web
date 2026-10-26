import { afterEach, describe, expect, it, vi } from "vitest";
import { EvaluationBackendClient } from "./evaluation-backend.client";

const runningStatus = {
  job_id: "6ada424d56e34ca6ab99d801",
  status: "running",
  progress: 0.2777777777777778,
  message: "evaluating 10/36 units",
  started_at: "2026-10-22T17:05:17.086040+00:00",
  completed_at: null,
  error_message: null,
};

describe("EvaluationBackendClient status contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("accepts a running status that sends null for unset fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(runningStatus), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );

    const client = new EvaluationBackendClient("http://plane.test", "token");
    await expect(client.getStatus(runningStatus.job_id)).resolves.toEqual({
      job_id: runningStatus.job_id,
      status: "running",
      progress: runningStatus.progress,
      message: runningStatus.message,
      started_at: runningStatus.started_at,
    });
  });

  it("accepts a running status that omits unset fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              job_id: "job-1",
              status: "running",
              progress: 0.5,
              message: "evaluating 1/2 units",
              started_at: "2026-10-22T17:05:17.086040+00:00",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    );

    const client = new EvaluationBackendClient("http://plane.test", "token");
    await expect(client.getStatus("job-1")).resolves.toMatchObject({
      job_id: "job-1",
      status: "running",
      progress: 0.5,
    });
  });
});
