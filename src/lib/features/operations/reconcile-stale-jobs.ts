import { type Db, type ObjectId } from "mongodb";
import { BenchmarkService } from "../benchmarks/workflows/runs/benchmark.service";
import { BENCHMARKS_COLLECTION } from "../benchmarks/workflows/runs/benchmark.schema";
import { GoldenSynthesisService } from "../golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { GOLDEN_SYNTHESIS_JOBS_COLLECTION } from "../golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { QuickCompareService } from "../quick-compare/workflows/quick-compare/quick-compare.service";
import { QUICK_COMPARES_COLLECTION } from "../quick-compare/workflows/quick-compare/quick-compare.schema";
import { logger } from "../../shared/logger";

/** Records with no progress for this long are checked against their queued job. */
export const STALE_EXECUTION_JOB_MS = 15 * 60 * 1000;
const MAX_PER_KIND = 25;

export interface StaleJobReconcileResult {
	benchmarks: number;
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
		syncBenchmark?: (db: Db, organizationId: ObjectId, id: ObjectId) => Promise<void>;
		syncTrial?: (db: Db, organizationId: ObjectId, id: ObjectId) => Promise<void>;
		syncSynthesis?: (db: Db, organizationId: ObjectId, id: ObjectId) => Promise<void>;
	},
): Promise<StaleJobReconcileResult> {
	const cutoff = new Date(now.getTime() - STALE_EXECUTION_JOB_MS);
	const result: StaleJobReconcileResult = {
		benchmarks: 0,
		trials: 0,
		synthesis: 0,
		failed: 0,
	};

	const benchmarks = await db
		.collection<StaleJobRow>(BENCHMARKS_COLLECTION)
		.find({
			status: { $in: ["queued", "running"] },
			updatedAt: { $lte: cutoff },
			$or: [{ kind: "run" }, { kind: { $exists: false }, status: { $ne: "draft" } }],
		})
		.sort({ updatedAt: 1 })
		.limit(MAX_PER_KIND)
		.toArray();
	for (const doc of benchmarks) {
		try {
			if (deps?.syncBenchmark) {
				await deps.syncBenchmark(db, doc.organizationId, doc._id);
			} else {
				await new BenchmarkService(db, doc.organizationId).reconcileWithJob(doc._id);
			}
			result.benchmarks += 1;
		} catch (err) {
			logger.error({ err }, "stale job not reconciled");
			result.failed += 1;
		}
	}

	const trials = await db
		.collection<StaleJobRow>(QUICK_COMPARES_COLLECTION)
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
				await new QuickCompareService(db, doc.organizationId, {
					viewerIsSuperadmin: true,
				}).reconcileWithJob(doc._id);
			}
			result.trials += 1;
		} catch (err) {
			logger.error({ err }, "stale job not reconciled");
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
				await new GoldenSynthesisService(db, doc.organizationId).reconcileWithJob(doc._id);
			}
			result.synthesis += 1;
		} catch (err) {
			logger.error({ err }, "stale job not reconciled");
			result.failed += 1;
		}
	}

	return result;
}
