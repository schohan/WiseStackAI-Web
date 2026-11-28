import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startMockForTest } from "../src/test-harness";
import type { MockHandle } from "../src/server";

const AUTH = { authorization: "Bearer test-token", "content-type": "application/json" };

function submitBody(runId: string, overrides: Record<string, unknown> = {}) {
  return {
    run_id: runId,
    dataset: {
      samples: [{ input: "What is 2+2?", expected_output: "4" }],
    },
    agent_config: {
      organization_id: "org_fixture",
      model_id: "model_a",
      provider_id: "openai",
    },
    model_ids: ["model_a", "model_b"],
    runs_per_sample: 1,
    eval_config: { metrics: ["accuracy"], metadata: { mock_scenario: "success-fast" } },
    models: [
      { model_id: "model_a", display_name: "Model A", provider_id: "openai" },
      { model_id: "model_b", display_name: "Model B", provider_id: "openai" },
    ],
    ...overrides,
  };
}

async function waitForStatus(
  mock: MockHandle,
  jobId: string,
  target: string,
  timeoutMs = 5000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${mock.url}/evals/${jobId}/status`, { headers: AUTH });
    const body = (await res.json()) as { status: string };
    if (body.status === target) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`timeout waiting for status ${target}`);
}

describe("mock evaluation backend — job API", () => {
  let mock: MockHandle;

  beforeEach(async () => {
    mock = await startMockForTest({ internalServiceToken: "test-token" });
  });

  afterEach(async () => {
    await mock.stop();
  });

  it("returns 200 on /healthz without a bearer", async () => {
    const res = await fetch(`${mock.url}/healthz`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("returns 200 on /readyz without a bearer", async () => {
    const res = await fetch(`${mock.url}/readyz`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("returns an empty trace for a known eval", async () => {
    const jobId = "job_test_trace";
    const submit = await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(submitBody(jobId)),
    });
    expect(submit.status).toBe(202);

    const res = await fetch(`${mock.url}/evals/${jobId}/trace`, { headers: AUTH });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { job_id: string; events: unknown[] };
    expect(body.job_id).toBe(jobId);
    expect(body.events).toEqual([]);
  });

  it("returns 404 on /evals/:jobId/trace when the job is unknown", async () => {
    const res = await fetch(`${mock.url}/evals/missing/trace`, { headers: AUTH });
    expect(res.status).toBe(404);
  });

  it("rejects POST /evals/run without a bearer", async () => {
    const res = await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(401);
  });

  it("rejects an invalid submit payload with 422", async () => {
    const res = await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ run_id: "x" }),
    });
    expect(res.status).toBe(422);
  });

  it("accepts a run and serves status then results", async () => {
    const jobId = "job_test_001";
    const res = await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(submitBody(jobId)),
    });
    expect(res.status).toBe(202);
    const accepted = (await res.json()) as { job_id: string; status: string };
    expect(accepted.job_id).toBe(jobId);
    expect(accepted.status).toBe("queued");

    await waitForStatus(mock, jobId, "completed");

    const statusRes = await fetch(`${mock.url}/evals/${jobId}/status`, { headers: AUTH });
    expect(statusRes.status).toBe(200);
    const statusBody = (await statusRes.json()) as { status: string; progress: number };
    expect(statusBody.status).toBe("completed");
    expect(statusBody.progress).toBe(1);

    const resultsRes = await fetch(`${mock.url}/evals/${jobId}/results`, { headers: AUTH });
    expect(resultsRes.status).toBe(200);
    const resultsBody = (await resultsRes.json()) as {
      results: unknown[];
      summary: { model_results: unknown[] };
    };
    expect(resultsBody.results.length).toBeGreaterThan(0);
    expect(resultsBody.summary.model_results.length).toBe(2);
  });

  it("does not complete success-realistic jobs immediately", async () => {
    const jobId = "job_test_realistic";
    const res = await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(
        submitBody(jobId, {
          eval_config: {
            metrics: ["accuracy"],
            metadata: { mock_scenario: "success-realistic" },
          },
        }),
      ),
    });
    expect(res.status).toBe(202);

    await new Promise((r) => setTimeout(r, 300));

    const statusRes = await fetch(`${mock.url}/evals/${jobId}/status`, { headers: AUTH });
    const statusBody = (await statusRes.json()) as { status: string };
    expect(["queued", "running"]).toContain(statusBody.status);
    expect(statusBody.status).not.toBe("completed");

    const resultsRes = await fetch(`${mock.url}/evals/${jobId}/results`, { headers: AUTH });
    expect(resultsRes.status).toBe(409);
  });

  it("returns 409 for results when not completed", async () => {
    const jobId = "job_test_pending";
    await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(
        submitBody(jobId, {
          eval_config: {
            metrics: ["accuracy"],
            metadata: { mock_scenario: "success-slow" },
          },
        }),
      ),
    });

    const resultsRes = await fetch(`${mock.url}/evals/${jobId}/results`, { headers: AUTH });
    expect(resultsRes.status).toBe(409);
  });

  it("cancels an in-flight run", async () => {
    const jobId = "job_test_cancel";
    await fetch(`${mock.url}/evals/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(
        submitBody(jobId, {
          eval_config: {
            metrics: ["accuracy"],
            metadata: { mock_scenario: "cancel-while-running" },
          },
        }),
      ),
    });

    await waitForStatus(mock, jobId, "running", 3000);

    const cancelRes = await fetch(`${mock.url}/evals/${jobId}/cancel`, {
      method: "POST",
      headers: AUTH,
    });
    expect(cancelRes.status).toBe(200);

    await waitForStatus(mock, jobId, "cancelled", 3000);
  });
});
