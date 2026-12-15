import { EventEmitter } from "node:events";

/**
 * In-process notice that a job's stored state changed, so server-sent event streams can push
 * it to open pages at once. It reaches listeners in this process only (ROLE=all, or a write made
 * by web itself). Writes from a worker process reach the stream through its database re-read
 * (`job-event-stream.ts`).
 */
export type JobUpdateKind = "quick_compare";

const BUS_KEY = Symbol.for("wisestack.jobUpdateBus");

function bus(): EventEmitter {
  const holder = globalThis as typeof globalThis & { [BUS_KEY]?: EventEmitter };
  // One emitter per process, even when dev hot-reload loads this module twice.
  if (!holder[BUS_KEY]) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(0);
    holder[BUS_KEY] = emitter;
  }
  return holder[BUS_KEY];
}

export function publishJobUpdate(kind: JobUpdateKind, id: string): void {
  bus().emit(`${kind}:${id}`);
}

/** Calls `listener` after each update to that job. Returns the unsubscribe function. */
export function onJobUpdate(kind: JobUpdateKind, id: string, listener: () => void): () => void {
  const event = `${kind}:${id}`;
  bus().on(event, listener);
  return () => {
    bus().off(event, listener);
  };
}
