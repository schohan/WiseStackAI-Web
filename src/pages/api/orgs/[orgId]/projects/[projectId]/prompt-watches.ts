import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  serializePromptWatch,
  withPromptWatchAuth,
} from "../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch-http";
import { DriftRepository } from "../../../../../../lib/features/drift/workflows/watch/drift.repository";
import { PromptWatchService } from "../../../../../../lib/features/drift/workflows/prompt-check/prompt-watch.service";
import { findAccessibleProject } from "../../../../../../lib/modules/projects/project-access";

export const prerender = false;

/**
 * Everything the project's Watches page lists: model choice watches (newest first, each with its open
 * alert), choices with no watch, open alerts on approved models, and the organization's schedule.
 */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptWatchAuth(context, "view");
  if (auth instanceof Response) return auth;
  const raw = context.params.projectId;
  if (!raw || !ObjectId.isValid(raw) || !(await findAccessibleProject(auth.db, auth.orgId, auth.actorId, new ObjectId(raw)))) {
    return jsonResponse({ error: "Project not found", code: "NOT_FOUND" }, 404);
  }
  const service = new PromptWatchService(auth.db, auth.orgId);
  const projectId = new ObjectId(raw);
  const drift = new DriftRepository(auth.db, auth.orgId);
  const [watches, unwatched, approvedAlerts, config] = await Promise.all([
    service.listByProject(projectId),
    service.unwatchedChoices(projectId),
    drift.openBenchmarkAlerts(projectId),
    drift.findConfig(),
  ]);
  const alerts = await service.openAlerts(watches.map((watch) => watch._id));
  return jsonResponse({
    watches: watches.map((watch) => serializePromptWatch(watch, alerts.get(watch._id.toString()))),
    unwatched,
    approvedAlerts,
    schedule: config
      ? {
          paused: !config.enabled,
          schedule: config.schedule,
          lastRunAt: config.lastScheduledScanAt?.toISOString() ?? null,
          since: config.createdAt.toISOString(),
        }
      : null,
    access: auth.access,
  });
}
