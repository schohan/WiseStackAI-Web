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

/** `{ inferenceId }`: takes a found new model off the watch's list. */
export async function POST(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "configure");
  if (auth instanceof Response) return auth;
  const trial = await comparisonForCaller(auth.db, auth.orgId, auth.actorId, context.params.matchId);
  if (trial instanceof Response) return trial;
  const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.inferenceId !== "string" || !body.inferenceId.trim()) {
    return jsonResponse({ error: "inferenceId is required", code: "VALIDATION_ERROR" }, 400);
  }
  const service = new PromptWatchService(auth.db, auth.orgId);
  try {
    const watch = await service.dismissNewModel(trial._id, body.inferenceId, {
      actorId: auth.actorId,
      headers: context.request.headers,
    });
    const alert = (await service.openAlerts([watch._id])).get(watch._id.toString());
    return jsonResponse({ watch: serializePromptWatch(watch, alert), access: auth.access });
  } catch (err) {
    return promptWatchErrorResponse(err);
  }
}
