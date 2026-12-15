import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_QUICK_COMPARE_POLL_MS,
  quickComparePollSettled,
  watchQuickCompare,
} from "./quick-compare-poll";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

class FakeEventSource {
  static last: FakeEventSource | undefined;
  closed = false;
  private listeners = new Map<string, (event: { data: string }) => void>();
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(type: string, listener: (event: { data: string }) => void) {
    this.listeners.set(type, listener);
  }
  close() {
    this.closed = true;
  }
  push(trial: unknown) {
    this.listeners.get("trial")?.({ data: JSON.stringify(trial) });
  }
}

describe("quickComparePollSettled", () => {
  it("stays open until a completed run has outputs", () => {
    expect(quickComparePollSettled({ status: "queued" })).toBe(false);
    expect(quickComparePollSettled({ status: "running", outputs: [] })).toBe(false);
    expect(quickComparePollSettled({ status: "completed", outputs: [] })).toBe(false);
    expect(quickComparePollSettled({ status: "completed" })).toBe(false);
    expect(
      quickComparePollSettled({ status: "completed", outputs: [{ text: "answer" }] }),
    ).toBe(true);
    expect(quickComparePollSettled({ status: "failed", outputs: [] })).toBe(true);
    expect(quickComparePollSettled({ status: "cancelled", outputs: [] })).toBe(true);
  });
});

describe("watchQuickCompare", () => {
  beforeEach(() => {
    FakeEventSource.last = undefined;
    vi.stubGlobal("EventSource", FakeEventSource);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("applies pushed updates and closes the stream once the match settles", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => jsonResponse({ trial: { status: "running", outputs: [] } }));
    const seen: string[] = [];
    const stop = watchQuickCompare("org", "trial", (trial) => seen.push(trial.status));
    const source = FakeEventSource.last!;
    expect(source.url).toBe("/api/orgs/org/quick-compare/trial/events");
    await vi.advanceTimersByTimeAsync(0);

    source.push({ status: "running", outputs: [] });
    source.push({ status: "completed", outputs: [{ text: "answer" }] });
    expect(seen).toEqual(["running", "running", "completed"]);
    expect(source.closed).toBe(true);

    source.push({ status: "failed" });
    await vi.advanceTimersByTimeAsync(DEFAULT_QUICK_COMPARE_POLL_MS * 2);
    expect(seen).toHaveLength(3);
    stop();
  });

  it("ignores a response that arrives after the watch stops", async () => {
    let resolveFetch: (value: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const updates: string[] = [];
    const stop = watchQuickCompare("org", "trial", (trial) => {
      updates.push(trial.status);
    });
    stop();
    expect(FakeEventSource.last?.closed).toBe(true);
    resolveFetch(jsonResponse({ trial: { status: "completed", outputs: [{ text: "answer" }] } }));
    await Promise.resolve();
    await Promise.resolve();
    expect(updates).toEqual([]);
  });

  it("polls at the interval the server sends, 30 s until it does", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const bodies = [
      { trial: { status: "running", outputs: [] } },
      { trial: { status: "running", outputs: [] }, pollIntervalMs: 10_000 },
    ];
    vi.stubGlobal("fetch", async () => {
      const body = bodies[Math.min(calls, bodies.length - 1)];
      calls += 1;
      return jsonResponse(body);
    });
    const stop = watchQuickCompare("org", "trial", () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(DEFAULT_QUICK_COMPARE_POLL_MS - 1);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(3);
    stop();
  });

  it("keeps polling a completed run that has no outputs yet, without EventSource", async () => {
    vi.stubGlobal("EventSource", undefined);
    vi.useFakeTimers();
    const bodies = [
      { status: "completed", outputs: [] },
      { status: "completed", outputs: [{ text: "answer" }] },
    ];
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      const trial = bodies[Math.min(calls, bodies.length - 1)];
      calls += 1;
      return jsonResponse({ trial, pollIntervalMs: 5_000 });
    });
    const seen: number[] = [];
    const stop = watchQuickCompare("org", "trial", (trial) => {
      seen.push(Array.isArray(trial.outputs) ? trial.outputs.length : 0);
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([0]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calls).toBe(2);
    stop();
  });
});
