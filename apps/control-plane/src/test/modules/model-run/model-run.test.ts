import { describe, expect, it } from "vitest";
import { ChatError } from "../../../lib/modules/inference/chat-completion";
import { createMockCaller } from "../../../lib/modules/model-run/mock-caller";
import {
  modelFailureDetails,
  runModels,
  summarizeModelRun,
  type ModelCaller,
  type ModelRunSpec,
} from "../../../lib/modules/model-run/model-run";
import { PROVIDER_ACCOUNT_LIMIT_MESSAGE } from "../../../lib/shared/provider-account-failure";

const spec = (count: number): ModelRunSpec => ({
  prompt: "Hi",
  models: Array.from({ length: count }, (_, i) => ({ inferenceId: `acme/m${i}`, providerSlug: "acme" })),
});
const signal = () => new AbortController().signal;

describe("runModels", () => {
  it("runs every model in order, at most four at once, and reports progress", async () => {
    let running = 0;
    let peak = 0;
    const call: ModelCaller = async (model) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running -= 1;
      return { inferenceId: model.inferenceId, text: "ok" };
    };
    const progress: number[] = [];
    const outputs = await runModels(spec(7), call, { signal: signal(), onProgress: (done) => void progress.push(done) });
    expect(outputs.map((o) => o.inferenceId)).toEqual(spec(7).models.map((m) => m.inferenceId));
    expect(peak).toBe(4);
    expect(progress).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("retries a retryable provider error up to three times and records a permanent one at once", async () => {
    const calls = new Map<string, number>();
    const call: ModelCaller = async (model) => {
      const n = (calls.get(model.inferenceId) ?? 0) + 1;
      calls.set(model.inferenceId, n);
      if (model.inferenceId === "acme/m0") throw new ChatError("busy", 429);
      if (model.inferenceId === "acme/m1") throw new ChatError("bad request", 400);
      if (n === 1) throw new ChatError("blip", 503);
      return { inferenceId: model.inferenceId, text: "ok" };
    };
    const outputs = await runModels(spec(3), call, { signal: signal() });
    expect(outputs).toEqual([
      { inferenceId: "acme/m0", error: "busy" },
      { inferenceId: "acme/m1", error: "bad request" },
      { inferenceId: "acme/m2", text: "ok" },
    ]);
    expect([...calls.values()]).toEqual([3, 1, 2]);
  });

  it("stops when the run is cancelled", async () => {
    const controller = new AbortController();
    const pending = runModels(spec(2), createMockCaller("success-realistic"), { signal: controller.signal });
    controller.abort("cancelled");
    await expect(pending).rejects.toBe("cancelled");
  });
});

describe("summarizeModelRun", () => {
  it("completes when any model answered and fails only when none did", () => {
    expect(summarizeModelRun([{ inferenceId: "a", text: "ok" }])).toMatchObject({ status: "completed" });
    expect(summarizeModelRun([{ inferenceId: "a", text: "ok" }, { inferenceId: "b", error: "x" }])).toMatchObject({
      status: "completed",
      errorMessage: "1 of 2 models failed",
    });
    expect(summarizeModelRun([{ inferenceId: "a", text: "  " }, { inferenceId: "b", error: "x" }])).toMatchObject({
      status: "failed",
      errorMessage: "2 of 2 models failed",
    });
  });

  it("hides our provider-account limits from the customer", () => {
    const summary = summarizeModelRun([{ inferenceId: "a", error: PROVIDER_ACCOUNT_LIMIT_MESSAGE }]);
    expect(summary.status).toBe("failed");
    expect(summary.errorMessage).toBe(PROVIDER_ACCOUNT_LIMIT_MESSAGE);
    expect(summary.outputs[0]?.error).toBe(PROVIDER_ACCOUNT_LIMIT_MESSAGE);
  });

  it("redacts long tokens in failure details", () => {
    const token = "a".repeat(40);
    expect(modelFailureDetails([{ inferenceId: "a", error: `key ${token} refused` }, { inferenceId: "b", text: "ok" }])).toEqual([
      { inferenceId: "a", error: "key [redacted] refused" },
    ]);
  });
});

describe("mock caller", () => {
  it("fails models by scenario and returns media for media models", async () => {
    const partial = await runModels(spec(2), createMockCaller("partial-fail"), { signal: signal() });
    expect(partial.map((o) => Boolean(o.error))).toEqual([false, true]);

    const video = await runModels(
      { prompt: "A fox", models: [{ inferenceId: "v/clip", providerSlug: "v", outputModalities: ["video"] }] },
      createMockCaller("success-fast"),
      { signal: signal() },
    );
    expect(video[0]?.assets?.map((a) => a.kind)).toEqual(["video"]);
  });
});
