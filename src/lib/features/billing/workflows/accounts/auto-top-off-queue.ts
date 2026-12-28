import type { Db, ObjectId } from "mongodb";
import { JobQueueRepository } from "../../../../modules/job-queue/job-queue.repository";
import { JobConflictError } from "../../../../modules/job-queue/job-queue.schema";
import { logger } from "../../../../shared/logger";

export const AUTO_TOP_OFF_JOB = "auto_top_off";

export interface AutoTopOffJobPayload {
  organizationId: string;
}

/**
 * Asks a worker to buy the organization's chosen pack. One at a time per organization, so runs that
 * end together charge once. Never throws: the run that spent the credits has nothing to do with it.
 */
export async function queueAutoTopOff(db: Db, orgId: ObjectId): Promise<void> {
  const queue = new JobQueueRepository(db);
  const activeKey = `auto-top-off:${orgId}`;
  try {
    if (await queue.getActiveByKey(activeKey)) return;
    await queue.enqueue<AutoTopOffJobPayload>({
      type: AUTO_TOP_OFF_JOB,
      payload: { organizationId: orgId.toString() },
      activeKey,
    });
  } catch (err) {
    if (err instanceof JobConflictError) return;
    logger.error({ err, orgId: orgId.toString() }, "auto top-off not queued");
  }
}
