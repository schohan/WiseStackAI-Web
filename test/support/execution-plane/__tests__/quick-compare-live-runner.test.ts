import { describe, expect, it } from "vitest";
import { createLogger } from "../src/logger";
import { TrialJobRegistry } from "../src/quick-compare-job-registry";
import { OpenRouterChatError } from "../src/openrouter-chat";
import { failedModelsMessage, runLiveTrial } from "../src/quick-compare-live-runner";
import type { QuickCompareRunRequest } from "@contracts";

const logger = createLogger("silent");

function payload(): QuickCompareRunRequest {
  return {
    job_id: "job_live",
    organization_id: "org_1",
    prompt: "Explain gravity",
    models: [
      { inference_id: "acme/alpha" },
      { inference_id: "acme/beta" },
    ],
  };
}

describe("live trial runner", () => {
  it("completes when every model succeeds", async () => {
    const registry = new TrialJobRegistry();
    registry.register({ jobId: "job_live", status: "queued", startedAt: Date.now() });
    await runLiveTrial({
      payload: payload(),
      registry,
      abortSignal: new AbortController().signal,
      logger,
      chat: async ({ model }) => ({
        text: `ok ${model}`,
        latencyMs: 12,
        tokenCount: 9,
      }),
    });
    const entry = registry.get("job_live");
    expect(entry?.status).toBe("completed");
    expect(entry?.outputs).toHaveLength(2);
    expect(entry?.outputs?.[0]?.text).toBe("ok acme/alpha");
    expect(entry?.errorMessage).toBeUndefined();
  });

  it("completes with per-model errors when at least one succeeds", async () => {
    const registry = new TrialJobRegistry();
    registry.register({ jobId: "job_live", status: "queued", startedAt: Date.now() });
    await runLiveTrial({
      payload: payload(),
      registry,
      abortSignal: new AbortController().signal,
      logger,
      chat: async ({ model }) => {
        if (model === "acme/beta") throw new OpenRouterChatError("Rate limited", 429);
        return { text: "ok", latencyMs: 8, tokenCount: 4 };
      },
    });
    const entry = registry.get("job_live");
    expect(entry?.status).toBe("completed");
    expect(entry?.errorMessage).toBe(failedModelsMessage(1, 2));
    expect(entry?.outputs?.[0]?.text).toBe("ok");
    expect(entry?.outputs?.[1]?.error).toBe("Rate limited");
  });

  it("fails the job when every model errors", async () => {
    const registry = new TrialJobRegistry();
    registry.register({ jobId: "job_live", status: "queued", startedAt: Date.now() });
    await runLiveTrial({
      payload: payload(),
      registry,
      abortSignal: new AbortController().signal,
      logger,
      chat: async () => {
        throw new OpenRouterChatError("down", 503);
      },
    });
    const entry = registry.get("job_live");
    expect(entry?.status).toBe("failed");
    expect(entry?.errorMessage).toBe(failedModelsMessage(2, 2));
    expect(entry?.outputs?.every((row) => row.error)).toBe(true);
  });
});
