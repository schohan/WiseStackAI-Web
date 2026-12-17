import type { APIContext } from "astro";
import {
  comparisonForCaller,
  jsonResponse,
  promptWatchErrorResponse,
  serializePromptWatch,
  withPromptWatchAuth,
} from "../../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch-http";
import { PromptWatchService } from "../../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch.service";

export const prerender = false;

/** The last checked answer becomes the baseline; the watch's open alert is resolved. */
export async function POST(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "configure");
  if (auth instanceof Response) return auth;
  const trial = await comparisonForCaller(auth.db, auth.orgId, auth.actorId, context.params.matchId);
  if (trial instanceof Response) return trial;
  try {
    const watch = await new PromptWatchService(auth.db, auth.orgId).acceptLatest(trial._id, {
      actorId: auth.actorId,
      headers: context.request.headers,
    });
    return jsonResponse({ watch: serializePromptWatch(watch, null), access: auth.access });
  } catch (err) {
    return promptWatchErrorResponse(err);
  }
}
