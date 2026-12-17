import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  serializePromptWatch,
  withPromptWatchAuth,
} from "../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch-http";
import { PromptWatchService } from "../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch.service";
import { findAccessibleProject } from "../../../../../../lib/modules/projects/project-access";

export const prerender = false;

/** The project's model choice watches, newest first, each with its open alert. */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "view");
  if (auth instanceof Response) return auth;
  const raw = context.params.projectId;
  if (!raw || !ObjectId.isValid(raw) || !(await findAccessibleProject(auth.db, auth.orgId, auth.actorId, new ObjectId(raw)))) {
    return jsonResponse({ error: "Project not found", code: "NOT_FOUND" }, 404);
  }
  const service = new PromptWatchService(auth.db, auth.orgId);
  const watches = await service.listByProject(new ObjectId(raw));
  const alerts = await service.openAlerts(watches.map((watch) => watch._id));
  return jsonResponse({
    watches: watches.map((watch) => serializePromptWatch(watch, alerts.get(watch._id.toString()))),
    access: auth.access,
  });
}
