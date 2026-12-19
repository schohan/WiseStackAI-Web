import type { Db, ObjectId } from "mongodb";
import { pausedProjectIds } from "../../../../modules/projects/project-activity";
import { getDriftAccess } from "../watch/drift-access";
import { DRIFT_PROMPT_WATCHES_COLLECTION, type PromptWatchDocument } from "./prompt-watch.schema";
import { PromptWatchService } from "./prompt-watch.service";

export interface PromptCheckScheduleResult {
  queued: number;
  skipped: number;
  failed: number;
}

/**
 * Queues one check for every enabled model choice watch of an org. Called from the org's due drift
 * scan, so checks follow the drift config's daily or weekly schedule. A watch whose last check is
 * still queued or running is left alone, and so is every watch in an archived or deleted project. A failure on one watch (credits, queue) doesn't stop the rest.
 */
export async function queueDuePromptChecks(
  db: Db,
  organizationId: ObjectId,
  options: { maxCredits?: number } = {},
): Promise<PromptCheckScheduleResult> {
  const result: PromptCheckScheduleResult = { queued: 0, skipped: 0, failed: 0 };
  if (!(await getDriftAccess(db, organizationId)).featureEnabled) return result;
  const watches = await db
    .collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION)
    .find(
      { organizationId, enabled: true, "lastCheck.status": { $nin: ["queued", "running"] } },
      { projection: { _id: 1, projectId: 1 } },
    )
    .limit(500)
    .toArray();
  const paused = await pausedProjectIds(db, organizationId, watches.map((watch) => watch.projectId));
  const service = new PromptWatchService(db, organizationId);
  for (const watch of watches) {
    if (paused.has(watch.projectId.toString())) continue;
    try {
      const updated = await service.queueCheck(watch._id, { trigger: "scheduled", maxCredits: options.maxCredits });
      if (updated.lastCheck?.status === "skipped") result.skipped += 1;
      else result.queued += 1;
    } catch {
      // queueCheck records the reason on the watch's last check.
      result.failed += 1;
    }
  }
  return result;
}
