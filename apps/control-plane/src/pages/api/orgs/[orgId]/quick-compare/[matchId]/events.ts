import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  parseObjectId,
  quickCompareView,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { onJobUpdate } from "../../../../../../lib/modules/live-updates/job-update-bus";
import { quickComparePollSettled } from "../../../../../../lib/quick-compare-poll";
import type { QuickCompareStatus } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.schema";

export const prerender = false;

/** Comment lines keep proxies from closing an idle stream. */
const HEARTBEAT_MS = 25_000;
/** The browser reconnects after this; the page's fallback poll covers the gap. */
const MAX_STREAM_MS = 15 * 60_000;

/**
 * Server-sent events for one match: `event: trial` with the same payload as GET, sent now and
 * after every stored change (execution-plane callbacks, cancel, rerun). The stream ends once the
 * match settles.
 */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.read");
  if (auth instanceof Response) return auth;
  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  const service = trialService(auth.db, auth.orgId, auth);
  const headers = context.request.headers;
  const read = () =>
    service.getQuickCompare(trialId, { headers, actorId: new ObjectId(auth.session.user.id) });
  let first;
  try {
    first = await read();
  } catch (err) {
    return trialErrorResponse(err);
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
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
      const send = async (trial: Awaited<ReturnType<typeof read>>) => {
        const view = await quickCompareView(auth, headers, trial);
        write(`event: trial\ndata: ${JSON.stringify(view)}\n\n`);
        if (quickComparePollSettled(view as { status: QuickCompareStatus; outputs?: unknown })) close();
      };
      // Updates are sent one at a time, each from a fresh read, so the last one wins.
      const refresh = () => {
        queue = queue
          .then(async () => {
            if (!closed) await send(await read());
          })
          .catch(() => close());
      };

      const unsubscribe = onJobUpdate("quick_compare", trialId.toString(), refresh);
      const heartbeat = setInterval(() => write(": ping\n\n"), HEARTBEAT_MS);
      const lifetime = setTimeout(close, MAX_STREAM_MS);
      const onAbort = () => close();
      context.request.signal.addEventListener("abort", onAbort);
      cleanup = () => {
        unsubscribe();
        clearInterval(heartbeat);
        clearTimeout(lifetime);
        context.request.signal.removeEventListener("abort", onAbort);
      };

      write("retry: 5000\n\n");
      queue = send(first).catch(() => close());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
