import { frequencyMs } from "../../../../run-frequency";
import { getRunLimit } from "../../../../modules/run-limits/run-limits";
import { sumCosts } from "../../../model-registry/workflows/catalog/model-pricing";
import { pausedProjectIds } from "../../../../modules/projects/project-activity";
import { filterByOrgAccess } from "../../../../modules/model-access/model-access";
import { type Db, ObjectId } from "mongodb";
import { BenchmarkService } from "../../../benchmarks/workflows/runs/benchmark.service";
import {
	isFunctionalRecheckEnabled,
	resolveMaxChallengers,
} from "../../../benchmarks/workflows/runs/benchmark-governance.schema";
import {
	BenchmarkNotFoundError,
	BENCHMARKS_COLLECTION,
	type BenchmarkDocument,
	type BenchmarkSummary,
} from "../../../benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkRepository } from "../../../benchmarks/workflows/runs/benchmark.repository";
import { GoldenDatasetRepository } from "../../../golden-datasets/workflows/datasets/golden-dataset.repository";
import { WorkloadProfileRepository } from "../../../finops/workflows/portfolio/workload-profile.repository";
import {
	STAGED_MODELS_COLLECTION,
	type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { ComplianceService } from "../../../../modules/compliance/compliance.service";
import { PROJECTS_COLLECTION, type ProjectDocument } from "../../../../modules/projects/project.schema";
import { getDriftAccess } from "./drift-access";
import {
	DRIFT_CONFIGS_COLLECTION,
	DRIFT_WATCH_SNAPSHOTS_COLLECTION,
	type DriftConfigDocument,
	type DriftWatchSnapshotDocument,
} from "./drift.schema";
import { DriftRepository } from "./drift.repository";
import {
	DEFAULT_SCORE_TOLERANCE,
	challengerHoldsFunctionality,
	scoresForModel,
	selectSimilarChallengers,
} from "./drift-functional";
import { createAlert, eligibilityEvidence, savingsFor } from "./drift-scanner";
import { logger } from "../../../../shared/logger";

export interface FunctionalRunOutcome {
	benchmarkId: string;
	status: string;
	summary?: BenchmarkSummary;
	/** Null when a call's cost is unknown. */
	runCosts: Record<string, number | null>;
}

export interface FunctionalExecuteInput {
	watch: BenchmarkDocument;
	modelIds: string[];
	actorId: ObjectId;
	existingRunId?: string;
}

const TERMINAL = new Set(["completed", "failed", "cancelled"]);

async function defaultExecute(
	db: Db,
	organizationId: ObjectId,
	input: FunctionalExecuteInput,
): Promise<FunctionalRunOutcome> {
	const ctx = { actorId: input.actorId, headers: new Headers() };
	const service = new BenchmarkService(db, organizationId);
	let benchmarkId = input.existingRunId;
	if (!benchmarkId) {
		const dataset = input.watch.canonicalDataset;
		if (!dataset) throw new Error("Watched benchmark has no canonical dataset");
		const created = await service.createBenchmark({
			teamId: input.watch.teamId.toString(),
			projectId: input.watch.projectId?.toString(),
			name: `${input.watch.name} - drift re-benchmark`,
			description: `Scheduled drift comparison for ${input.watch._id.toString()}`,
			datasetId: dataset.datasetId.toString(),
			datasetVersion: dataset.datasetVersion,
			modelIds: input.modelIds,
			runTrigger: "drift",
			definitionId: input.watch._id.toString(),
			runMode: input.watch.runMode ?? "full",
			benchmarkProject: input.watch.benchmarkProject ?? "balanced",
			config: input.watch.config ?? input.watch.defaultConfig ?? {
				metrics: ["accuracy"],
				runsPerSample: 1,
			},
		}, ctx);
		await service.runBenchmark(created._id, ctx);
		benchmarkId = created._id.toString();
	}

	// A worker runs the benchmark. A short run is often done within the wait; a longer one is
	// picked up again on the next check through the watch's functionalRunId.
	let latest = await service.reconcileWithJob(new ObjectId(benchmarkId));
	for (let attempt = 0; attempt < 20 && latest && !TERMINAL.has(latest.status); attempt += 1) {
		await new Promise((resolve) => setTimeout(resolve, 200));
		latest = await service.reconcileWithJob(new ObjectId(benchmarkId));
	}
	const runCosts = await sumRunCosts(db, organizationId, new ObjectId(benchmarkId));
	return {
		benchmarkId,
		status: latest?.status ?? "failed",
		summary: latest?.summary,
		runCosts,
	};
}

async function sumRunCosts(
	db: Db,
	organizationId: ObjectId,
	benchmarkId: ObjectId,
): Promise<Record<string, number | null>> {
	const repo = new BenchmarkRepository(db, organizationId);
	const costs: Record<string, number | null> = {};
	let skip = 0;
	let total = Number.POSITIVE_INFINITY;
	while (skip < total) {
		const batch = await repo.getResults(benchmarkId, skip, 200);
		total = batch.total;
		for (const row of batch.results) {
			const id = row.modelId.toString();
			costs[id] = sumCosts([id in costs ? costs[id] : 0, row.metadata.cost]);
		}
		if (batch.results.length === 0) break;
		skip += batch.results.length;
	}
	return costs;
}

export async function runFunctionalDriftChecks(
	db: Db,
	options: {
		organizationId: ObjectId;
		execute?: (db: Db, organizationId: ObjectId, input: FunctionalExecuteInput) => Promise<FunctionalRunOutcome>;
		now?: Date;
	},
): Promise<{ runs: number; alertsCreated: number }> {
	const execute = options.execute ?? defaultExecute;
	const organizationId = options.organizationId;
	if (!(await getDriftAccess(db, organizationId)).featureEnabled) {
		return { runs: 0, alertsCreated: 0 };
	}
	const config = await db.collection<DriftConfigDocument>(DRIFT_CONFIGS_COLLECTION)
		.findOne({ organizationId });
	if (!config?.enabled || config.publishFunctionalAlerts !== true) {
		return { runs: 0, alertsCreated: 0 };
	}

	const watches = await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
		.find({
			organizationId,
			"driftWatch.enabled": true,
			approvedModel: { $exists: true },
			status: { $ne: "archived" },
		})
		.toArray();

	const paused = await pausedProjectIds(db, organizationId, watches.map((watch) => watch.projectId));
	// A re-check is a benchmark run nobody starts by hand, so the benchmark run limit spaces them.
	const now = options.now ?? new Date();
	const limit = await getRunLimit(db, organizationId, "benchmark");
	const dueBefore = new Date(now.getTime() - frequencyMs(limit.fastest));
	let runs = 0;
	let alertsCreated = 0;
	for (const watch of watches) {
		if (!isFunctionalRecheckEnabled(watch.driftWatch)) continue;
		if (watch.projectId && paused.has(watch.projectId.toString())) continue;
		try {
			const created = await runOneWatch(db, organizationId, watch, config, execute, { now, dueBefore });
			runs += created.runs;
			alertsCreated += created.alertsCreated;
		} catch (err) {
			logger.error({ err, orgId: organizationId.toString(), benchmarkId: watch._id.toString() }, "functional drift check failed");
		}
	}
	return { runs, alertsCreated };
}

async function runOneWatch(
	db: Db,
	organizationId: ObjectId,
	watch: BenchmarkDocument,
	config: DriftConfigDocument,
	execute: (db: Db, organizationId: ObjectId, input: FunctionalExecuteInput) => Promise<FunctionalRunOutcome>,
	schedule: { now: Date; dueBefore: Date },
): Promise<{ runs: number; alertsCreated: number }> {
	const dataset = watch.canonicalDataset;
	const approvedModelId = watch.approvedModel?.modelId;
	const actorId = watch.driftWatch?.enabledBy ?? watch.createdBy;
	if (!dataset || !approvedModelId || !actorId) return { runs: 0, alertsCreated: 0 };

	const snapshot = await db.collection<DriftWatchSnapshotDocument>(DRIFT_WATCH_SNAPSHOTS_COLLECTION)
		.findOne({ organizationId, benchmarkId: watch._id });

	if (snapshot?.functionalRunId) {
		const existing = await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
			.findOne({ _id: snapshot.functionalRunId, organizationId });
		if (existing && (existing.status === "queued" || existing.status === "running")) {
			const outcome = await executeWatch(db, organizationId, watch, execute, {
				watch,
				modelIds: existing.modelIds.map((id) => id.toString()),
				actorId,
				existingRunId: existing._id.toString(),
			});
			if (!outcome) return { runs: 0, alertsCreated: 0 };
			const alertsCreated = await applyOutcome(db, organizationId, watch, config, approvedModelId, outcome);
			if (TERMINAL.has(outcome.status) && outcome.status !== "completed") {
				await clearFunctionalRun(db, organizationId, watch._id);
			}
			return { runs: 0, alertsCreated };
		}
	}

	if (snapshot?.functionalRunAt && snapshot.functionalRunAt > schedule.dueBefore) return { runs: 0, alertsCreated: 0 };

	const approvedModel = await findModel(db, approvedModelId);
	if (!approvedModel) return { runs: 0, alertsCreated: 0 };
	const profile = await new WorkloadProfileRepository(db, organizationId)
		.findEffective({ teamId: watch.teamId, projectId: watch.projectId });
	if (!profile) return { runs: 0, alertsCreated: 0 };

	const version = await new GoldenDatasetRepository(db, organizationId)
		.getVersionByNumber(dataset.datasetId, dataset.datasetVersion);
	const sampleCount = version?.samples?.length ?? 0;
	if (sampleCount === 0) return { runs: 0, alertsCreated: 0 };

	const project = watch.projectId
		? await db.collection<ProjectDocument>(PROJECTS_COLLECTION).findOne({
			_id: watch.projectId,
			organizationId,
		})
		: null;
	const alternatives = await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION)
		.find({ _id: { $ne: approvedModel._id }, status: "active" })
		.limit(500)
		.toArray();
	const allowed = await new ComplianceService(db, organizationId).filterModels(alternatives);
	const challengers = selectSimilarChallengers({
		approvedModel,
		candidates: await filterByOrgAccess(db, organizationId, allowed.allowed),
		requirements: project?.requirements,
		workload: profile.scenarios.base,
		maxChallengers: resolveMaxChallengers(watch.driftWatch),
	});
	if (challengers.length === 0) return { runs: 0, alertsCreated: 0 };

	const modelIds = [approvedModel._id.toString(), ...challengers.map((model) => model._id.toString())];
	const metrics = watch.config?.metrics ?? watch.defaultConfig?.metrics ?? ["accuracy"];
	const runsPerSample = watch.config?.runsPerSample ?? watch.defaultConfig?.runsPerSample ?? 1;
	const credits = BenchmarkService.estimateCreditCost(modelIds.length, sampleCount, {
		runsPerSample,
		metrics,
		driftReEval: true,
	});
	if (config.maxCreditsPerRun != null && credits > config.maxCreditsPerRun) {
		return { runs: 0, alertsCreated: 0 };
	}

	const outcome = await executeWatch(db, organizationId, watch, execute, { watch, modelIds, actorId });
	if (!outcome) return { runs: 0, alertsCreated: 0 };
	await db.collection(DRIFT_WATCH_SNAPSHOTS_COLLECTION).updateOne(
		{ organizationId, benchmarkId: watch._id },
		{
			$set: { functionalRunId: new ObjectId(outcome.benchmarkId), functionalRunAt: schedule.now },
			$setOnInsert: { organizationId, benchmarkId: watch._id, modelId: approvedModelId, capturedAt: new Date() },
		},
		{ upsert: true },
	);
	const alertsCreated = await applyOutcome(db, organizationId, watch, config, approvedModel._id.toString(), outcome);
	if (TERMINAL.has(outcome.status) && outcome.status !== "completed") {
		await clearFunctionalRun(db, organizationId, watch._id);
	}
	return { runs: 1, alertsCreated };
}

async function applyOutcome(
	db: Db,
	organizationId: ObjectId,
	watch: BenchmarkDocument,
	config: DriftConfigDocument,
	approvedModelId: string,
	outcome: FunctionalRunOutcome,
): Promise<number> {
	if (outcome.status !== "completed" || !outcome.summary) return 0;
	const approvedModel = await findModel(db, approvedModelId);
	if (!approvedModel) return 0;
	const approvedModelScores = scoresForModel(outcome.summary, approvedModel._id.toString())
		?? scoresForModel(outcome.summary, approvedModelId);
	if (!approvedModelScores) return 0;
	const profile = await new WorkloadProfileRepository(db, organizationId)
		.findEffective({ teamId: watch.teamId, projectId: watch.projectId });
	if (!profile) return 0;
	const project = watch.projectId
		? await db.collection<ProjectDocument>(PROJECTS_COLLECTION).findOne({
			_id: watch.projectId,
			organizationId,
		})
		: null;
	const tolerance = config.scoreTolerance ?? DEFAULT_SCORE_TOLERANCE;
	const metrics = watch.config?.metrics ?? watch.defaultConfig?.metrics ?? Object.keys(approvedModelScores);
	const repo = new DriftRepository(db, organizationId);
	let created = 0;
	for (const row of outcome.summary.modelResults) {
		const challengerId = row.modelId.toString();
		if (challengerId === approvedModel._id.toString() || challengerId === approvedModelId) continue;
		const gate = challengerHoldsFunctionality(approvedModelScores, row.scores, metrics, tolerance);
		if (!gate.held) continue;
		const challenger = await findModel(db, challengerId);
		if (!challenger) continue;
		const savings = savingsFor(approvedModel, challenger, profile.scenarios.base);
		if (!savings || savings.percent < config.economicSavingsThresholdPercent) continue;
		created += await createAlert(db, repo, {
			organizationId,
			type: "economic",
			projectId: watch.projectId,
			...(watch.scenarioId ? { scenarioId: watch.scenarioId } : {}),
			currentModelId: approvedModelId,
			alternativeModelId: challengerId,
			benchmarkId: watch._id,
			teamId: watch.teamId,
			message: `${challenger.displayName} stayed within ${tolerance} of ${approvedModel.displayName} on the canonical dataset and projects ${savings.percent}% cheaper.`,
			dedupeKey: `economic-functional:${watch._id}:${challengerId}:${Math.round(savings.percent)}`,
			priceSnapshots: {
				current: {
					modelId: approvedModel._id.toString(),
					pricing: approvedModel.pricing,
					capturedAt: new Date(),
					source: "model_registry",
				},
				alternative: {
					modelId: challenger._id.toString(),
					pricing: challenger.pricing,
					capturedAt: new Date(),
					source: "model_registry",
				},
			},
			workloadProfile: {
				profileId: profile._id,
				name: profile.name,
				scenario: profile.scenarios.base,
			},
			projectedSavings: savings,
			eligibilityEvidence: eligibilityEvidence(project?.requirements, challenger),
			functionalComparison: {
				scoreTolerance: tolerance,
				approvedModelId: approvedModel._id.toString(),
				challengerModelId: challengerId,
				metrics: gate.metrics,
				approvedModelRunCost: outcome.runCosts[approvedModel._id.toString()]
					?? outcome.runCosts[approvedModelId]
					?? null,
				challengerRunCost: outcome.runCosts[challengerId] ?? null,
			},
			reBenchmarkId: new ObjectId(outcome.benchmarkId),
			compliance: { current: approvedModel.compliance, alternative: challenger.compliance },
			confidence: approvedModel.dataQuality === "complete" ? 0.95 : approvedModel.dataQuality === "partial" ? 0.75 : 0.5,
			dataQuality: approvedModel.dataQuality,
			severity: savings.percent >= 30 ? "warning" : "info",
			detectedAt: new Date(),
		}, config.notifyInApp);
	}
	return created;
}

async function executeWatch(
	db: Db,
	organizationId: ObjectId,
	watch: BenchmarkDocument,
	execute: (db: Db, organizationId: ObjectId, input: FunctionalExecuteInput) => Promise<FunctionalRunOutcome>,
	input: FunctionalExecuteInput,
): Promise<FunctionalRunOutcome | null> {
	try {
		return await execute(db, organizationId, input);
	} catch (err) {
		// The run was deleted while the watch still pointed at it.
		if (err instanceof BenchmarkNotFoundError) {
			await clearFunctionalRun(db, organizationId, watch._id);
			return null;
		}
		throw err;
	}
}

async function clearFunctionalRun(db: Db, organizationId: ObjectId, benchmarkId: ObjectId): Promise<void> {
	await db.collection(DRIFT_WATCH_SNAPSHOTS_COLLECTION).updateOne(
		{ organizationId, benchmarkId },
		{ $unset: { functionalRunId: "" } },
	);
}

async function findModel(db: Db, id: string): Promise<ModelDocument | null> {
	const query = ObjectId.isValid(id)
		? { $or: [{ _id: new ObjectId(id) }, { identifier: id }, { modelSlug: id }] }
		: { $or: [{ identifier: id }, { modelSlug: id }, { identifier: id.split("/").pop() }] };
	return db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).findOne(query);
}
