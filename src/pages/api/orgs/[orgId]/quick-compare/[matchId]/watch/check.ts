import type { APIContext } from "astro";
import { inference } from "../../../../../../../lib/config";
import {
  comparisonForCaller,
  jsonResponse,
  promptWatchErrorResponse,
  serializePromptWatch,
  withPromptWatchAuth,
} from "../../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch-http";
import { PromptWatchService } from "../../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch.service";

export const prerender = false;

/** Charges for one check and queues it now. `mockScenario` is honoured only while inference is mock. */
export async function POST(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "configure");
  if (auth instanceof Response) return auth;
  const trial = await comparisonForCaller(auth.db, auth.orgId, auth.actorId, context.params.matchId);
  if (trial instanceof Response) return trial;
  const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
  const service = new PromptWatchService(auth.db, auth.orgId);
  const watch = await service.findByComparison(trial._id);
  if (!watch) return jsonResponse({ error: "Turn on the watch first", code: "NOT_FOUND" }, 404);
  try {
    const queued = await service.queueCheck(watch._id, {
      trigger: "manual",
      actorId: auth.actorId,
      ...(inference.mode === "mock" && typeof body.mockScenario === "string" ? { mockScenario: body.mockScenario } : {}),
    });
    const alert = (await service.openAlerts([queued._id])).get(queued._id.toString());
    return jsonResponse({ watch: serializePromptWatch(queued, alert), access: auth.access }, 202);
  } catch (err) {
    return promptWatchErrorResponse(err);
  }
}
