import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  serializePromptWatch,
  withPromptWatchAuth,
} from "../../../../../lib/features/drift/workflows/prompt-check/prompt-watch-http";
import { PromptWatchService } from "../../../../../lib/features/drift/workflows/prompt-check/prompt-watch.service";
import { findAccessibleProject } from "../../../../../lib/modules/projects/project-access";
import { watchSummary } from "../../../../../lib/find/project-tab-views";
import type { PromptWatchView } from "../../../../../lib/prompt-watch-api";

export const prerender = false;

/** Most projects one request may ask about; the Projects page sends one team's list. */
const MAX_PROJECT_IDS = 200;

/**
 * GET ?projectIds=a,b,c → { summaries: { [projectId]: { watching, answerChanges, newModels, lastCheckAt } } }.
 * Model choice watches for the Projects page cards, counted as on each project's Watches tab.
 * Projects the caller can't open, or with no watches, are left out. 403 FEATURE_DISABLED when drift is off.
 */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "view");
  if (auth instanceof Response) return auth;

  const raw = (context.url.searchParams.get("projectIds") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (raw.length > MAX_PROJECT_IDS) {
    return jsonResponse({ error: `Ask about at most ${MAX_PROJECT_IDS} projects at a time.`, code: "VALIDATION_ERROR" }, 400);
  }
  if (raw.some((id) => !ObjectId.isValid(id))) {
    return jsonResponse({ error: "Invalid projectIds", code: "VALIDATION_ERROR" }, 400);
  }

  const ids = [...new Set(raw)].map((id) => new ObjectId(id));
  const open = await Promise.all(ids.map((id) => findAccessibleProject(auth.db, auth.orgId, auth.actorId, id)));
  const allowed = ids.filter((_, index) => open[index]);

  const service = new PromptWatchService(auth.db, auth.orgId);
  const watches = await service.listByProjects(allowed);
  const alerts = await service.openAlerts(watches.map((watch) => watch._id));
  const byProject = new Map<string, PromptWatchView[]>();
  for (const watch of watches) {
    const key = watch.projectId.toString();
    const view = serializePromptWatch(watch, alerts.get(watch._id.toString())) as unknown as PromptWatchView;
    byProject.set(key, [...(byProject.get(key) ?? []), view]);
  }
  const summaries = Object.fromEntries([...byProject].map(([projectId, views]) => [projectId, watchSummary(views)]));
  return jsonResponse({ summaries });
}
