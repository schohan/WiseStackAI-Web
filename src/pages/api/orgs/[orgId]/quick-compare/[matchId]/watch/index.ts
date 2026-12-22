import type { APIContext } from "astro";
import {
  comparisonForCaller,
  driftScheduleView,
  jsonResponse,
  promptWatchErrorResponse,
  serializePromptWatch,
  withPromptWatchAuth,
} from "../../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch-http";
import { PromptWatchService } from "../../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch.service";

export const prerender = false;

/** The comparison's drift watch (null when it has none), the schedule it runs on, and what the caller may do with it. */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "view");
  if (auth instanceof Response) return auth;
  const trial = await comparisonForCaller(auth.db, auth.orgId, auth.actorId, context.params.matchId);
  if (trial instanceof Response) return trial;
  const service = new PromptWatchService(auth.db, auth.orgId);
  const [watch, schedule] = await Promise.all([
    service.findByComparison(trial._id),
    driftScheduleView(auth.db, auth.orgId),
  ]);
  const alert = watch ? (await service.openAlerts([watch._id])).get(watch._id.toString()) : null;
  return jsonResponse({ watch: watch ? serializePromptWatch(watch, alert) : null, schedule, access: auth.access });
}

/**
 * `{ enabled, similarityThreshold?, frequency? }` turns the answer check on (baseline: the chosen answer)
 * or off. A frequency faster than the run limit is refused; null follows the organization's schedule.
 * `{ newModels }` turns the new model watch on or off. One of the two per request.
 */
export async function PUT(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "configure");
  if (auth instanceof Response) return auth;
  const trial = await comparisonForCaller(auth.db, auth.orgId, auth.actorId, context.params.matchId);
  if (trial instanceof Response) return trial;
  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  if (typeof body.enabled !== "boolean" && typeof body.newModels !== "boolean") {
    return jsonResponse({ error: "Send enabled or newModels as a boolean", code: "VALIDATION_ERROR" }, 400);
  }
  const ctx = { actorId: auth.actorId, headers: context.request.headers };
  const service = new PromptWatchService(auth.db, auth.orgId);
  try {
    const watch = typeof body.newModels === "boolean"
      ? await service.watchNewModels(trial._id, body.newModels, ctx)
      : body.enabled
        ? await service.enable(trial._id, { similarityThreshold: body.similarityThreshold, frequency: body.frequency }, ctx)
        : await service.disable(trial._id, ctx);
    const alert = (await service.openAlerts([watch._id])).get(watch._id.toString());
    return jsonResponse({ watch: serializePromptWatch(watch, alert), access: auth.access });
  } catch (err) {
    return promptWatchErrorResponse(err);
  }
}
