import { ObjectId, type Db } from "mongodb";
import { type JobHandler, RetryableJobError } from "../../../../modules/job-queue/job-worker";
import { runAutoTopOff } from "./auto-top-off";
import type { AutoTopOffJobPayload } from "./auto-top-off-queue";

/** Charges for an auto top-off on a worker. The job's id names the purchase, so a retry can't charge twice. */
export function autoTopOffJobHandler(db: Db): JobHandler<AutoTopOffJobPayload> {
  return {
    async run({ job, payload }) {
      try {
        await runAutoTopOff(db, new ObjectId(payload.organizationId), job._id.toHexString());
      } catch (err) {
        // A declined card isn't an error here. This is Stripe or the database being out of reach.
        throw new RetryableJobError(err instanceof Error ? err.message : String(err));
      }
    },
  };
}
