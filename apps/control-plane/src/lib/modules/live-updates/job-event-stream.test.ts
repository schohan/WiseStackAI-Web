import { describe, expect, it } from "vitest";
import { createJobEventStream } from "./job-event-stream";

type State = { status: string; step: number };

async function readEvents(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("event:"))
    .map((chunk) => chunk.split("\ndata: ")[1]);
}

describe("createJobEventStream", () => {
  it("sends a change written by another process, found by re-reading, without any bus notice", async () => {
    // Stands in for the database: another process (the worker) moves the job on.
    let stored: State = { status: "running", step: 1 };
    setTimeout(() => (stored = { status: "running", step: 2 }), 15);
    setTimeout(() => (stored = { status: "completed", step: 3 }), 40);

    const events = await readEvents(
      createJobEventStream<State>({
        event: "trial",
        first: stored,
        read: async () => stored,
        toPayload: async (state) => state,
        settled: (payload) => (payload as State).status === "completed",
        subscribe: () => () => {},
        signal: new AbortController().signal,
        recheckMs: 5,
      }),
    );

    // Each distinct state once, in order, then the stream closes on the settled one.
    expect(events.map((data) => JSON.parse(data).step)).toEqual([1, 2, 3]);
  });

  it("sends at once on an in-process notice and stops when the client goes away", async () => {
    let stored: State = { status: "running", step: 1 };
    let notify = () => {};
    let unsubscribed = false;
    const client = new AbortController();

    const stream = createJobEventStream<State>({
      event: "trial",
      first: stored,
      read: async () => stored,
      toPayload: async (state) => state,
      settled: () => false,
      subscribe: (listener) => {
        notify = listener;
        return () => (unsubscribed = true);
      },
      signal: client.signal,
      recheckMs: 60_000,
    });
    setTimeout(() => {
      stored = { status: "running", step: 2 };
      notify();
      setTimeout(() => client.abort(), 10);
    }, 5);

    const events = await readEvents(stream);
    expect(events.map((data) => JSON.parse(data).step)).toEqual([1, 2]);
    expect(unsubscribed).toBe(true);
  });
});
