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
    const res = await fetch(`${mock.url}/model-matcher/${jobId}/status`, { headers: AUTH });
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

  it("accepts POST /model-matcher/run and returns per-model outputs", async () => {
    const jobId = `trial_${Date.now()}`;
    const submit = await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId)),
    });
    expect(submit.status).toBe(202);
    await waitForTrialStatus(mock, jobId, "completed");
    const results = await fetch(`${mock.url}/model-matcher/${jobId}/results`, { headers: AUTH });
    expect(results.status).toBe(200);
    const body = (await results.json()) as {
      status: string;
      outputs: Array<{ inference_id: string; text?: string }>;
    };
    expect(body.status).toBe("completed");
    expect(body.outputs).toHaveLength(2);
    expect(body.outputs[0]?.text).toContain("acme/alpha");
    expect(body.outputs[0]).not.toHaveProperty("assets");
  });

  it("returns image, audio, and video assets when the model declares those outputs", async () => {
    const jobId = `trial_media_${Date.now()}`;
    const body = trialBody(jobId);
    body.prompt = "A fox crossing a frozen lake";
    body.models = [
      {
        inference_id: "bytedance/seedance-2.0-fast",
        display_name: "Seedance",
        provider_slug: "bytedance",
        output_modalities: ["image", "audio", "video"],
      },
    ];
    const submit = await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(body),
    });
    expect(submit.status).toBe(202);
    await waitForTrialStatus(mock, jobId, "completed");
    const results = await fetch(`${mock.url}/model-matcher/${jobId}/results`, { headers: AUTH });
    const result = (await results.json()) as {
      outputs: Array<{
        text?: string;
        assets?: Array<{ kind: string; url: string; mime_type?: string; poster_url?: string }>;
      }>;
    };
    const output = result.outputs[0];
    expect(output?.text).toContain("Mock image, audio, and video");
    expect(output?.text).toContain("A fox crossing a frozen lake");
    expect(output?.assets?.map((asset) => asset.kind)).toEqual(["image", "audio", "video"]);
    expect(output?.assets?.[0]?.url).toMatch(/^data:image\/svg\+xml/);
    expect(output?.assets?.[0]?.url).toContain("fox");
    expect(output?.assets?.[1]?.mime_type).toBe("audio/wav");
    expect(output?.assets?.[1]?.url).toMatch(/^data:audio\/wav;base64,/);
    expect(output?.assets?.[2]?.mime_type).toBe("video/mp4");
    expect(output?.assets?.[2]?.url).toMatch(/^data:video\/mp4;base64,/);
    expect(output?.assets?.[2]?.poster_url).toMatch(/^data:image\/svg\+xml/);
  });

  it("serves legacy /trials/* aliases for status, results, and cancel", async () => {
    const jobId = `trial_alias_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "success-fast")),
    });
    await waitForTrialStatus(mock, jobId, "completed");
    const status = await fetch(`${mock.url}/trials/${jobId}/status`, { headers: AUTH });
    expect(status.status).toBe(200);
    const results = await fetch(`${mock.url}/trials/${jobId}/results`, { headers: AUTH });
    expect(results.status).toBe(200);
  });

  it("fails when mock_scenario is fail-run", async () => {
    const jobId = `trial_fail_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "fail-run")),
    });
    await waitForTrialStatus(mock, jobId, "failed");
  });

  it("cancels an in-flight trial", async () => {
    const jobId = `trial_cancel_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "cancel-while-running")),
    });
    const cancel = await fetch(`${mock.url}/model-matcher/${jobId}/cancel`, {
      method: "POST",
      headers: AUTH,
    });
    expect(cancel.status).toBe(200);
    await waitForTrialStatus(mock, jobId, "cancelled");
  });

  it("lists trials on admin jobs", async () => {
    const jobId = `trial_admin_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId)),
    });
    await waitForTrialStatus(mock, jobId, "completed");
    const list = await fetch(`${mock.url}/admin/jobs/model-matcher`, { headers: AUTH });
    expect(list.status).toBe(200);
    const body = (await list.json()) as { jobs: Array<{ job_id: string }>; total: number };
    expect(body.jobs.some((j) => j.job_id === jobId)).toBe(true);
  });

  it("rejects invalid payload with 422", async () => {
    const res = await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ job_id: "x" }),
    });
    expect(res.status).toBe(422);
  });

  it("completes partial-fail with mixed outputs and error_message", async () => {
    const jobId = `trial_partial_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "partial-fail")),
    });
    await waitForTrialStatus(mock, jobId, "completed");
    const results = await fetch(`${mock.url}/model-matcher/${jobId}/results`, { headers: AUTH });
    const body = (await results.json()) as {
      status: string;
      error_message?: string;
      outputs: Array<{ inference_id: string; text?: string; error?: string }>;
    };
    expect(body.status).toBe("completed");
    expect(body.error_message).toBe("1 of 2 models failed");
    expect(body.outputs[0]?.text).toContain("acme/alpha");
    expect(body.outputs[1]?.error).toBe("Mock model failure");
  });

  it("fails all-fail with per-model errors", async () => {
    const jobId = `trial_all_fail_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "all-fail")),
    });
    await waitForTrialStatus(mock, jobId, "failed");
  });

  it("uses OpenRouter when the flag is on and mock_scenario is omitted", async () => {
    await mock.stop();
    mock = await startMockForTest({
      internalServiceToken: "test-token",
      config: {
        featureOpenRouterModelMatcher: true,
        openRouterApiKey: "sk-test",
        openRouterFetch: async (_url, init) => {
          const payload = JSON.parse(String(init?.body)) as { model: string };
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: `Live ${payload.model}` } }],
              usage: { total_tokens: 7 },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        },
      },
    });
    const jobId = `trial_live_${Date.now()}`;
    const body = trialBody(jobId);
    delete (body as { metadata?: unknown }).metadata;
    const submit = await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(body),
    });
    expect(submit.status).toBe(202);
    const accepted = (await submit.json()) as { scenario: string };
    expect(accepted.scenario).toBe("openrouter");
    await waitForTrialStatus(mock, jobId, "completed");
    const results = await fetch(`${mock.url}/model-matcher/${jobId}/results`, { headers: AUTH });
    const resultBody = (await results.json()) as {
      outputs: Array<{ text?: string }>;
    };
    expect(resultBody.outputs[0]?.text).toBe("Live acme/alpha");
  });

  it("keeps mock_scenario even when OpenRouter is enabled", async () => {
    await mock.stop();
    mock = await startMockForTest({
      internalServiceToken: "test-token",
      config: {
        featureOpenRouterModelMatcher: true,
        openRouterApiKey: "sk-test",
        openRouterFetch: async () => {
          throw new Error("should not call OpenRouter");
        },
      },
    });
    const jobId = `trial_flag_mock_${Date.now()}`;
    await fetch(`${mock.url}/model-matcher/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(trialBody(jobId, "success-fast")),
    });
    await waitForTrialStatus(mock, jobId, "completed");
    const results = await fetch(`${mock.url}/model-matcher/${jobId}/results`, { headers: AUTH });
    const body = (await results.json()) as {
      outputs: Array<{
        text?: string;
        token_count?: number;
        usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
      }>;
    };
    expect(body.outputs[0]?.text).toContain("Mock output from");
    const usage = body.outputs[0]?.usage;
    expect(usage?.prompt_tokens).toBeGreaterThan(0);
    expect(usage?.completion_tokens).toBeGreaterThan(0);
    expect(usage?.total_tokens).toBe((usage?.prompt_tokens ?? 0) + (usage?.completion_tokens ?? 0));
    expect(body.outputs[0]?.token_count).toBe(usage?.total_tokens);
  });
});
