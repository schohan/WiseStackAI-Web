import { type Db, type ObjectId } from "mongodb";
import { EvaluationService } from "../evaluations/workflows/runs/evaluation.service";
import { EVALUATIONS_COLLECTION } from "../evaluations/workflows/runs/evaluation.schema";
import { GoldenSynthesisService } from "../golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { GOLDEN_SYNTHESIS_JOBS_COLLECTION } from "../golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { ModelMatcherService } from "../model-matcher/workflows/matcher/model-matcher.service";
import { MODEL_MATCHERS_COLLECTION } from "../model-matcher/workflows/matcher/model-matcher.schema";

/** Jobs with no progress for this long are pulled from the execution plane. */
export const STALE_EXECUTION_JOB_MS = 15 * 60 * 1000;
const MAX_PER_KIND = 25;

export interface StaleJobReconcileResult {
	evaluations: number;
	trials: number;
	synthesis: number;
	failed: number;
}

interface StaleJobRow {
	_id: ObjectId;
	organizationId: ObjectId;
}

export async function reconcileStaleExecutionJobs(
	db: Db,
	now = new Date(),
	deps?: {
		syncEvaluation?: (db: Db, organizationId: ObjectId, id: ObjectId) => Promise<void>;
		syncTrial?: (db: Db, organizationId: ObjectId, id: ObjectId) => Promise<void>;
		syncSynthesis?: (db: Db, organizationId: ObjectId, id: ObjectId) => Promise<void>;
	},
): Promise<StaleJobReconcileResult> {
	const cutoff = new Date(now.getTime() - STALE_EXECUTION_JOB_MS);
	const result: StaleJobReconcileResult = {
		evaluations: 0,
		trials: 0,
		synthesis: 0,
		failed: 0,
	};

	const evaluations = await db
		.collection<StaleJobRow>(EVALUATIONS_COLLECTION)
		.find({
			status: { $in: ["queued", "running"] },
			updatedAt: { $lte: cutoff },
			$or: [{ kind: "run" }, { kind: { $exists: false }, status: { $ne: "draft" } }],
		})
		.sort({ updatedAt: 1 })
		.limit(MAX_PER_KIND)
		.toArray();
	for (const doc of evaluations) {
		try {
			if (deps?.syncEvaluation) {
				await deps.syncEvaluation(db, doc.organizationId, doc._id);
			} else {
				await new EvaluationService(db, doc.organizationId).syncFromBackend(doc._id);
			}
			result.evaluations += 1;
		} catch {
			result.failed += 1;
		}
	}

	const trials = await db
		.collection<StaleJobRow>(MODEL_MATCHERS_COLLECTION)
		.find({
			status: { $in: ["queued", "running"] },
			updatedAt: { $lte: cutoff },
		})
		.sort({ updatedAt: 1 })
		.limit(MAX_PER_KIND)
		.toArray();
	for (const doc of trials) {
		try {
			if (deps?.syncTrial) {
				await deps.syncTrial(db, doc.organizationId, doc._id);
			} else {
				await new ModelMatcherService(db, doc.organizationId, {
					viewerIsSuperadmin: true,
				}).syncFromBackend(doc._id);
			}
			result.trials += 1;
		} catch {
			result.failed += 1;
		}
	}

	const synthesis = await db
		.collection<StaleJobRow>(GOLDEN_SYNTHESIS_JOBS_COLLECTION)
		.find({
			status: { $in: ["queued", "parsing", "generating"] },
			updatedAt: { $lte: cutoff },
		})
		.sort({ updatedAt: 1 })
		.limit(MAX_PER_KIND)
		.toArray();
	for (const doc of synthesis) {
		try {
			if (deps?.syncSynthesis) {
				await deps.syncSynthesis(db, doc.organizationId, doc._id);
			} else {
				await new GoldenSynthesisService(db, doc.organizationId).syncJob(doc._id);
			}
			result.synthesis += 1;
		} catch {
			result.failed += 1;
		}
	}

	return result;
}
