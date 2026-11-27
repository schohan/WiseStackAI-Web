import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../../test/helpers/mongodb";
import { EVALUATIONS_COLLECTION } from "../evaluations/workflows/runs/evaluation.schema";
import { MODEL_MATCHERS_COLLECTION } from "../model-matcher/workflows/matcher/model-matcher.schema";
import { GOLDEN_SYNTHESIS_JOBS_COLLECTION } from "../golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import {
	STALE_EXECUTION_JOB_MS,
	reconcileStaleExecutionJobs,
} from "./reconcile-stale-jobs";

let db: Db;

beforeAll(async () => {
	db = await setupTestDb();
});

afterAll(async () => {
	await teardownTestDb();
});

beforeEach(async () => {
	await clearTestDb();
});

describe("reconcileStaleExecutionJobs", () => {
	it("syncs only jobs that have been quiet past the threshold, and caps the batch", async () => {
		const now = new Date("2026-10-26T16:00:00.000Z");
		const stale = new Date(now.getTime() - STALE_EXECUTION_JOB_MS - 1000);
		const fresh = new Date(now.getTime() - 60_000);
		const orgId = new ObjectId();
		const staleEval = new ObjectId();
		const freshEval = new ObjectId();
		const staleTrial = new ObjectId();
		const staleSynthesis = new ObjectId();

		await db.collection(EVALUATIONS_COLLECTION).insertMany([
			{
				_id: staleEval,
				organizationId: orgId,
				kind: "run",
				status: "queued",
				name: "stale",
				modelIds: [],
				createdBy: orgId,
				createdAt: stale,
				updatedAt: stale,
			},
			{
				_id: freshEval,
				organizationId: orgId,
				kind: "run",
				status: "running",
				name: "fresh",
				modelIds: [],
				createdBy: orgId,
				createdAt: fresh,
				updatedAt: fresh,
			},
		]);
		await db.collection(MODEL_MATCHERS_COLLECTION).insertOne({
			_id: staleTrial,
			organizationId: orgId,
			status: "running",
			updatedAt: stale,
			createdAt: stale,
		});
		await db.collection(GOLDEN_SYNTHESIS_JOBS_COLLECTION).insertOne({
			_id: staleSynthesis,
			organizationId: orgId,
			status: "parsing",
			updatedAt: stale,
			createdAt: stale,
		});

		const seen = { evaluations: [] as string[], trials: [] as string[], synthesis: [] as string[] };
		const result = await reconcileStaleExecutionJobs(db, now, {
			syncEvaluation: async (_db, _org, id) => {
				seen.evaluations.push(id.toString());
			},
			syncTrial: async (_db, _org, id) => {
				seen.trials.push(id.toString());
			},
			syncSynthesis: async (_db, _org, id) => {
				seen.synthesis.push(id.toString());
			},
		});

		expect(result).toEqual({ evaluations: 1, trials: 1, synthesis: 1, failed: 0 });
		expect(seen.evaluations).toEqual([staleEval.toString()]);
		expect(seen.trials).toEqual([staleTrial.toString()]);
		expect(seen.synthesis).toEqual([staleSynthesis.toString()]);
	});
});
