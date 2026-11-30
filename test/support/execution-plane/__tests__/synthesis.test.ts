import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startMockForTest } from "../src/test-harness";
import type { MockHandle } from "../src/server";

const AUTH = { authorization: "Bearer test-token", "content-type": "application/json" };

function synthesisBody(jobId: string) {
  return {
    job_id: jobId,
    organization_id: "org_fixture",
    mode: "from_contexts",
    provider: "deepeval",
    contexts: [
      ["Water freezes at 0 degrees Celsius.", "The chemical formula for water is H2O."],
    ],
    options: { max_goldens_per_context: 2, include_expected_output: true },
  };
}

async function waitForSynthesisStatus(
  mock: MockHandle,
  jobId: string,
  target: string,
  timeoutMs = 5000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${mock.url}/synthesis/${jobId}/status`, { headers: AUTH });
    const body = (await res.json()) as { status: string };
    if (body.status === target) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`timeout waiting for synthesis status ${target}`);
}

describe("mock execution plane — synthesis API", () => {
  let mock: MockHandle;

  beforeEach(async () => {
    mock = await startMockForTest({ internalServiceToken: "test-token" });
  });

  afterEach(async () => {
    await mock.stop();
  });

  it("accepts POST /synthesis/run and returns draft goldens", async () => {
    const jobId = `syn_${Date.now()}`;
    const submit = await fetch(`${mock.url}/synthesis/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify(synthesisBody(jobId)),
    });
    expect(submit.status).toBe(202);

    await waitForSynthesisStatus(mock, jobId, "ready_for_review");

    const results = await fetch(`${mock.url}/synthesis/${jobId}/results`, { headers: AUTH });
    expect(results.status).toBe(200);
    const body = (await results.json()) as {
      draft_samples: Array<{ input: string; expected_output: string }>;
    };
    expect(body.draft_samples.length).toBe(2);
    expect(body.draft_samples[0].input).toContain("Water freezes");
  });

  it("pre-fills one extraction draft per document image", async () => {
    const jobId = `syn_img_${Date.now()}`;
    const submit = await fetch(`${mock.url}/synthesis/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({
        job_id: jobId,
        organization_id: "org_fixture",
        mode: "from_images",
        provider: "deepeval",
        documents: [
          { document_id: "f1", original_name: "r1.png", mime_type: "image/png", download_url: "https://files.example/1" },
          { document_id: "f2", original_name: "r2.png", mime_type: "image/png", download_url: "https://files.example/2" },
        ],
        options: {
          field_schema: [
            { name: "total", type: "money" },
            { name: "items", type: "list" },
          ],
          extraction_prompt: "Extract the total and items.",
        },
      }),
    });
    expect(submit.status).toBe(202);
    await waitForSynthesisStatus(mock, jobId, "ready_for_review");
    const body = (await (await fetch(`${mock.url}/synthesis/${jobId}/results`, { headers: AUTH })).json()) as {
      draft_samples: Array<{ input: string; document_id: string; extracted_fields: Record<string, unknown> }>;
    };
    expect(body.draft_samples.map((draft) => draft.document_id)).toEqual(["f1", "f2"]);
    expect(body.draft_samples[0].input).toBe("Extract the total and items.");
    expect(Object.keys(body.draft_samples[0].extracted_fields)).toEqual(["total", "items"]);
  });

  it("rejects invalid synthesis payload with 422", async () => {
    const res = await fetch(`${mock.url}/synthesis/run`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({ job_id: "x" }),
    });
    expect(res.status).toBe(422);
  });
});
