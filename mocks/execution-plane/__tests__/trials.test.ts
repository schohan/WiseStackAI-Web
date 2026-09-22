import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startMockForTest } from "../src/test-harness";
import type { MockHandle } from "../src/server";

const AUTH = { authorization: "Bearer test-token", "content-type": "application/json" };

function trialBody(jobId: string, scenario = "success-fast") {
  return {
    job_id: jobId,
    organization_id: "org_fixture",
    prompt: "Explain gravity in one sentence.",
    models: [
      { inference_id: "acme/alpha", display_name: "Alpha", provider_slug: "acme" },
      { inference_id: "acme/beta", display_name: "Beta", provider_slug: "acme" },
    ],
    metadata: { mock_scenario: scenario },
  };
}

async function waitForTrialStatus(
  mock: MockHandle,
  jobId: string,
  target: string,
  timeoutMs = 5000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${mock.url}/trials/${jobId}/status`, { headers: AUTH });
    const body = (await res.json()) as { status: string };
    if (body.status === target) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`timeout waiting for trial status ${target}`);
}

describe("mock execution plane — trials API", () => {
  let mock: MockHandle;

  beforeEach(async () => {
    mock = await startMockForTest({ internalServiceToken: "test-token" });
  });

  afterEach(async () => {
    await mock.stop();
  });

  it("accepts POST /trials/run and returns per-model outputs", async () => {
    const jobId = `trial_${Date.now()}`;
    const submit = await fetch(`${mock.url}/trials/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId)),
    });
    expect(submit.status).toBe(202);
    await waitForTrialStatus(mock, jobId, "completed");
    const results = await fetch(`${mock.url}/trials/${jobId}/results`, { headers: AUTH });
    expect(results.status).toBe(200);
    const body = (await results.json()) as {
      status: string;
      outputs: Array<{ inference_id: string; text?: string }>;
    };
    expect(body.status).toBe("completed");
    expect(body.outputs).toHaveLength(2);
    expect(body.outputs[0]?.text).toContain("acme/alpha");
  });

  it("fails when mock_scenario is fail-run", async () => {
    const jobId = `trial_fail_${Date.now()}`;
    await fetch(`${mock.url}/trials/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "fail-run")),
    });
    await waitForTrialStatus(mock, jobId, "failed");
  });

  it("cancels an in-flight trial", async () => {
    const jobId = `trial_cancel_${Date.now()}`;
    await fetch(`${mock.url}/trials/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "cancel-while-running")),
    });
    const cancel = await fetch(`${mock.url}/trials/${jobId}/cancel`, {
      method: "POST",
      headers: AUTH,
    });
    expect(cancel.status).toBe(200);
    await waitForTrialStatus(mock, jobId, "cancelled");
  });

  it("lists trials on admin jobs", async () => {
    const jobId = `trial_admin_${Date.now()}`;
    await fetch(`${mock.url}/trials/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId)),
    });
    await waitForTrialStatus(mock, jobId, "completed");
    const list = await fetch(`${mock.url}/admin/jobs/trials`, { headers: AUTH });
    expect(list.status).toBe(200);
    const body = (await list.json()) as { jobs: Array<{ job_id: string }>; total: number };
    expect(body.jobs.some((j) => j.job_id === jobId)).toBe(true);
  });

  it("rejects invalid payload with 422", async () => {
    const res = await fetch(`${mock.url}/trials/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ job_id: "x" }),
    });
    expect(res.status).toBe(422);
  });
});
