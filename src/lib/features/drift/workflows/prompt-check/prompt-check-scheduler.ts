import type { Db, ObjectId } from "mongodb";
import { suspendedOrgIds } from "../../../../modules/organization/org-suspension";
import { pausedProjectIds } from "../../../../modules/projects/project-activity";
import { getRunLimit } from "../../../../modules/run-limits/run-limits";
import { frequencyMs, RUN_FREQUENCIES, strictest, type RunFrequency } from "../../../../run-frequency";
import { logger } from "../../../../shared/logger";
import { getDriftAccess } from "../watch/drift-access";
import { DriftRepository } from "../watch/drift.repository";
import { DRIFT_PROMPT_WATCHES_COLLECTION, PromptWatchError, type PromptWatchDocument } from "./prompt-watch.schema";
import { dueSince, PromptWatchService } from "./prompt-watch.service";

export interface PromptCheckScheduleResult {
  queued: number;
  skipped: number;
  failed: number;
}

/** Most checks queued for one organization in a pass; the rest wait for the next one. */
const MAX_PER_PASS = 500;

/**
 * Queues the due answer checks of every organization. Maintenance calls this every few minutes. A
 * suspended organization is passed over, and one organization's failure doesn't stop the others.
 */
export async function runDuePromptChecks(db: Db, now = new Date()): Promise<PromptCheckScheduleResult> {
  const total: PromptCheckScheduleResult = { queued: 0, skipped: 0, failed: 0 };
  const orgIds = await db
    .collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION)
    .distinct("organizationId", { enabled: true });
  const suspended = await suspendedOrgIds(db, orgIds);
  for (const orgId of orgIds) {
    if (suspended.has(orgId.toString())) continue;
    try {
      const result = await queueDuePromptChecks(db, orgId, now);
      total.queued += result.queued;
      total.skipped += result.skipped;
      total.failed += result.failed;
    } catch (err) {
      logger.error({ err, orgId: orgId.toString() }, "scheduled answer checks failed");
    }
  }
  return total;
}

/**
 * Queues one check for each of an organization's model choice watches that is due: its own
 * frequency, or the organization's schedule when it has none, held back by the run limit as it is
 * now. Longest-waiting first. A watch whose last check is still queued or running is left alone, and
 * so is every watch in an archived or deleted project. A failure on one watch (credits, queue)
 * doesn't stop the rest.
 */
export async function queueDuePromptChecks(
  db: Db,
  organizationId: ObjectId,
  now = new Date(),
): Promise<PromptCheckScheduleResult> {
  const result: PromptCheckScheduleResult = { queued: 0, skipped: 0, failed: 0 };
  if (!(await getDriftAccess(db, organizationId)).featureEnabled) return result;
  const config = await new DriftRepository(db, organizationId).getConfig();
  if (!config.enabled) return result;
  const limit = (await getRunLimit(db, organizationId, "comparisonWatch")).fastest;
  const dueBefore = (chosen: RunFrequency | null | undefined) =>
    new Date(now.getTime() - frequencyMs(strictest(chosen ?? config.schedule, limit)));

  const col = db.collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION);
  const scope = { organizationId, enabled: true };
  const paused = await pausedProjectIds(db, organizationId, await col.distinct("projectId", scope));
  const watches = (
    await col
      .find(
        {
          ...scope,
          "lastCheck.status": { $nin: ["queued", "running"] },
          $or: [null, ...RUN_FREQUENCIES.map((row) => row.id)].map((frequency) => ({
            // Null also matches watches with no frequency field.
            frequency,
            $or: dueSince(dueBefore(frequency)),
          })),
        },
        { projection: { _id: 1, projectId: 1, frequency: 1 } },
      )
      .sort({ lastScheduledAt: 1 })
      .toArray()
  )
    .filter((watch) => !paused.has(watch.projectId.toString()))
    .slice(0, MAX_PER_PASS);

  const service = new PromptWatchService(db, organizationId);
  for (const watch of watches) {
    try {
      const updated = await service.queueCheck(watch._id, {
        trigger: "scheduled",
        maxCredits: config.maxCreditsPerRun,
        dueBefore: dueBefore(watch.frequency),
        now,
      });
      if (updated.lastCheck?.status === "skipped") result.skipped += 1;
      else result.queued += 1;
    } catch (err) {
      // Taken by another pass, or a manual check started meanwhile.
      if (err instanceof PromptWatchError && err.code === "CONFLICT") continue;
      // queueCheck records the reason on the watch's last check.
      result.failed += 1;
    }
  }
  return result;
}
