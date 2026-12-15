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
import {
  createJobEventStream,
  JOB_EVENT_STREAM_HEADERS,
} from "../../../../../../lib/modules/live-updates/job-event-stream";
import { quickComparePollSettled } from "../../../../../../lib/quick-compare-poll";
import type { QuickCompareStatus } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.schema";

export const prerender = false;

/**
 * Server-sent events for one match: `event: trial` with the same payload as GET, sent now and
 * after every stored change (worker updates, cancel, rerun), from any process. The stream ends
 * once the match settles.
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

  const stream = createJobEventStream({
    event: "trial",
    first,
    read,
    toPayload: (trial) => quickCompareView(auth, headers, trial),
    settled: (view) => quickComparePollSettled(view as { status: QuickCompareStatus; outputs?: unknown }),
    subscribe: (listener) => onJobUpdate("quick_compare", trialId.toString(), listener),
    signal: context.request.signal,
  });

  return new Response(stream, { headers: JOB_EVENT_STREAM_HEADERS });
}
