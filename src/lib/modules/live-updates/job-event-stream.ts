/** Comment lines keep proxies from closing an idle stream. */
const HEARTBEAT_MS = 25_000;
/** The browser reconnects after this; the page's fallback poll covers the gap. */
const MAX_STREAM_MS = 15 * 60_000;
/**
 * How often the stream re-reads the job from the database. The in-process bus only hears
 * writes made in this process; the worker usually runs in another one, so this is what
 * carries its updates to the page.
 */
export const JOB_STREAM_RECHECK_MS = 2_000;

export interface JobEventStreamOptions<T> {
  /** SSE event name, e.g. `trial`. */
  event: string;
  /** The first state, already read and authorized by the caller. */
  first: T;
  /** Reads the job's current state. */
  read: () => Promise<T>;
  /** Turns a state into the JSON payload sent to the page. */
  toPayload: (state: T) => Promise<unknown>;
  /** True once the payload is final; the stream then closes. */
  settled: (payload: unknown) => boolean;
  /** Subscribes to in-process update notices; returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
  /** Fires when the client goes away. */
  signal: AbortSignal;
  recheckMs?: number;
}

/**
 * Server-sent events for one job: the payload now, then again whenever it changes, until it
 * settles. Changes are found two ways: an in-process notice (fast, same process only) and a
 * re-read every `recheckMs` (any process). An unchanged payload is never sent twice.
 */
export function createJobEventStream<T>(options: JobEventStreamOptions<T>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let lastSent = "";
      let queue = Promise.resolve();
      const write = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      };
      const send = async (state: T) => {
        const payload = await options.toPayload(state);
        const data = JSON.stringify(payload);
        if (data !== lastSent) {
          lastSent = data;
          write(`event: ${options.event}\ndata: ${data}\n\n`);
        }
        if (options.settled(payload)) close();
      };
      // Reads run one at a time, each fresh, so the last one wins.
      const refresh = () => {
        queue = queue
          .then(async () => {
            if (!closed) await send(await options.read());
          })
          .catch(() => close());
      };

      const unsubscribe = options.subscribe(refresh);
      const recheck = setInterval(refresh, options.recheckMs ?? JOB_STREAM_RECHECK_MS);
      const heartbeat = setInterval(() => write(": ping\n\n"), HEARTBEAT_MS);
      const lifetime = setTimeout(close, MAX_STREAM_MS);
      const onAbort = () => close();
      options.signal.addEventListener("abort", onAbort);
      cleanup = () => {
        unsubscribe();
        clearInterval(recheck);
        clearInterval(heartbeat);
        clearTimeout(lifetime);
        options.signal.removeEventListener("abort", onAbort);
      };

      write("retry: 5000\n\n");
      queue = send(options.first).catch(() => close());
    },
    cancel() {
      cleanup();
    },
  });
}

export const JOB_EVENT_STREAM_HEADERS = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
} as const;
