import { afterEach, describe, expect, it, vi } from "vitest";
import { modelMatcherPollSettled, startModelMatcherPolling } from "./model-matcher-poll";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("modelMatcherPollSettled", () => {
  it("stays open until a completed run has outputs", () => {
    expect(modelMatcherPollSettled({ status: "queued" })).toBe(false);
    expect(modelMatcherPollSettled({ status: "running", outputs: [] })).toBe(false);
    expect(modelMatcherPollSettled({ status: "completed", outputs: [] })).toBe(false);
    expect(modelMatcherPollSettled({ status: "completed" })).toBe(false);
    expect(
      modelMatcherPollSettled({ status: "completed", outputs: [{ text: "answer" }] }),
    ).toBe(true);
    expect(modelMatcherPollSettled({ status: "failed", outputs: [] })).toBe(true);
    expect(modelMatcherPollSettled({ status: "cancelled", outputs: [] })).toBe(true);
  });
});

describe("startModelMatcherPolling", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("ignores a response that arrives after polling stops", async () => {
    let resolveFetch: (value: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const updates: string[] = [];
    const stop = startModelMatcherPolling("org", "trial", (trial) => {
      updates.push(trial.status);
    });
    stop();
    resolveFetch(jsonResponse({ trial: { status: "completed", outputs: [{ text: "answer" }] } }));
    await Promise.resolve();
    await Promise.resolve();
    expect(updates).toEqual([]);
  });

  it("waits out the interval while the job is still running", async () => {
    vi.useFakeTimers();
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      return jsonResponse({ trial: { status: "running", outputs: [] } });
    });
    const stop = startModelMatcherPolling("org", "trial", () => {}, 1200);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1199);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    stop();
  });

  it("keeps polling a completed run that has no outputs yet", async () => {
    vi.useFakeTimers();
    const bodies = [
      { status: "completed", outputs: [] },
      { status: "completed", outputs: [{ text: "answer" }] },
    ];
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      const trial = bodies[Math.min(calls, bodies.length - 1)];
      calls += 1;
      return jsonResponse({ trial });
    });
    const seen: Array<{ status: string; outputs?: unknown[] }> = [];
    const stop = startModelMatcherPolling(
      "org",
      "trial",
      (trial) => {
        seen.push(trial as { status: string; outputs?: unknown[] });
      },
      1200,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.map((trial) => trial.outputs?.length ?? 0)).toEqual([0]);
    await vi.advanceTimersByTimeAsync(1200);
    expect(seen.map((trial) => trial.outputs?.length ?? 0)).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(1200);
    expect(calls).toBe(2);
    stop();
  });
});
