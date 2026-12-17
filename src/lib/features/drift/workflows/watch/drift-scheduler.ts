import { type Db, type ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import { scanWatchedApprovedModels, type DriftScanResult } from "./drift-scanner";
import { runFunctionalDriftChecks, type FunctionalExecuteInput, type FunctionalRunOutcome } from "./drift-functional-runner";
import { DRIFT_CONFIGS_COLLECTION, type DriftConfigDocument } from "./drift.schema";
import { isOrgSuspended } from "../../../../modules/organization/org-suspension";
import { queueDuePromptChecks } from "../prompt-check/prompt-check-scheduler";
import { scanNewModelsForPromptWatches } from "../prompt-check/prompt-watch-new-models";

/**
 * Scheduler entry point. A deployment cron may call this at any cadence; each
 * organization is scanned only when its configured daily/weekly interval is due.
 * A suspended organization's turn is skipped (no scan, no charge) but still recorded,
 * so it isn't picked again on every run.
 */
export async function runDueDriftScans(
	db: Db,
	now = new Date(),
	deps?: {
		execute?: (db: Db, organizationId: ObjectId, input: FunctionalExecuteInput) => Promise<FunctionalRunOutcome>;
	},
): Promise<DriftScanResult[]> {
	const results: DriftScanResult[] = [];
	for (let count = 0; count < 100; count += 1) {
		const leaseId = randomUUID();
		const config = await db.collection<DriftConfigDocument>(DRIFT_CONFIGS_COLLECTION)
			.findOneAndUpdate(
				{
					enabled: true,
					$and: [
						{ $or: [
							{ schedulerLeaseExpiresAt: { $exists: false } },
							{ schedulerLeaseExpiresAt: { $lte: now } },
						] },
						{ $or: [
							{ lastScheduledScanAt: { $exists: false } },
							{ schedule: "daily", lastScheduledScanAt: { $lte: new Date(now.getTime() - 86_400_000) } },
							{ schedule: "weekly", lastScheduledScanAt: { $lte: new Date(now.getTime() - 7 * 86_400_000) } },
						] },
					],
				},
				{ $set: { schedulerLeaseId: leaseId, schedulerLeaseExpiresAt: new Date(now.getTime() + 15 * 60_000) } },
				{ sort: { lastScheduledScanAt: 1 }, returnDocument: "after" },
			);
		if (!config) break;
		if (!(await isOrgSuspended(db, config.organizationId))) {
			const result = await scanWatchedApprovedModels(db, {
				organizationId: config.organizationId,
				trigger: "scheduled",
			});
			const functional = await runFunctionalDriftChecks(db, {
				organizationId: config.organizationId,
				execute: deps?.execute,
			});
			result.alertsCreated += functional.alertsCreated;
			// Model choice watches: queue a re-check of each; their alerts arrive when the worker finishes.
			await queueDuePromptChecks(db, config.organizationId, { maxCredits: config.maxCreditsPerRun });
			// And their new model watches: free, alert only.
			const newModels = await scanNewModelsForPromptWatches(db, config.organizationId);
			result.alertsCreated += newModels.alertsCreated;
			results.push(result);
		}
		await db.collection(DRIFT_CONFIGS_COLLECTION).updateOne(
			{ _id: config._id, schedulerLeaseId: leaseId },
			{
				$set: { lastScheduledScanAt: now, updatedAt: now },
				$unset: { schedulerLeaseId: "", schedulerLeaseExpiresAt: "" },
			},
		);
	}
	return results;
}
