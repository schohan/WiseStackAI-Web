import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { challengerHoldsFunctionality, selectSimilarChallengers } from "../../../lib/features/drift/workflows/watch/drift-functional.js";
import { runFunctionalDriftChecks } from "../../../lib/features/drift/workflows/watch/drift-functional-runner.js";
import { scanWatchedApprovedModels } from "../../../lib/features/drift/workflows/watch/drift-scanner.js";
import { DRIFT_ALERTS_COLLECTION, DRIFT_CONFIGS_COLLECTION } from "../../../lib/features/drift/workflows/watch/drift.schema.js";
import { STAGED_MODELS_COLLECTION, type ModelDocument } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";
import { GOLDEN_DATASET_VERSIONS_COLLECTION } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import { WorkloadProfileRepository } from "../../../lib/features/finops/workflows/portfolio/workload-profile.repository.js";
import type { BenchmarkSummary } from "../../../lib/features/benchmarks/workflows/runs/benchmark.schema.js";

describe("drift functionality gate", () => {
	it("holds when every metric stays within tolerance", () => {
		const gate = challengerHoldsFunctionality(
			{ accuracy: 0.9, tool_accuracy: 0.8 },
			{ accuracy: 0.88, tool_accuracy: 0.8 },
			["accuracy", "tool_accuracy"],
			0.02,
		);
		expect(gate.held).toBe(true);
	});

	it("fails when one metric drops further than the tolerance", () => {
		const gate = challengerHoldsFunctionality(
			{ accuracy: 0.9 },
			{ accuracy: 0.8 },
			["accuracy"],
			0.02,
		);
		expect(gate.held).toBe(false);
	});

	it("fails when the challenger is missing a configured metric", () => {
		const gate = challengerHoldsFunctionality(
			{ accuracy: 0.9, tool_accuracy: 1 },
			{ accuracy: 0.9 },
			["accuracy", "tool_accuracy"],
			0.02,
		);
		expect(gate.held).toBe(false);
	});

	it("keeps only cheaper eligible models, capped", () => {
		const now = new Date();
		const providerId = new ObjectId();
		const model = (name: string, price: number): ModelDocument => ({
			_id: new ObjectId(),
			providerId,
			identifier: name,
			displayName: name,
			capabilities: ["chat"],
			contextWindow: 32_000,
			pricing: { input1kTokens: price, output1kTokens: price, currency: "USD" },
			leaderboardScores: {},
			deploymentOptions: ["api"],
			compliance: { hipaa: true, gdpr: true, soc2: true, dataResidency: ["us"] },
			status: "active",
			dataQuality: "complete",
			createdAt: now,
			updatedAt: now,
		}) as ModelDocument;
		const approvedModel = model("approvedModel", 0.01);
		const cheap = model("cheap", 0.002);
		const mid = model("mid", 0.004);
		const pricey = model("pricey", 0.02);
		const picked = selectSimilarChallengers({
			approvedModel,
			candidates: [pricey, mid, cheap],
			requirements: { taskType: "chat", compliance: { gdpr: true } },
			workload: {
				requestsPerPeriod: 1000,
				requestPeriod: "month",
				inputTokensPerRequest: 100,
				outputTokensPerRequest: 50,
				daysPerMonth: 30,
			},
			maxChallengers: 1,
		});
		expect(picked.map((item) => item.displayName)).toEqual(["cheap"]);
	});
});

describe("functional drift checks", () => {
	beforeAll(setupTestDb);
	afterAll(teardownTestDb);
	beforeEach(clearTestDb);

	it("does not emit a price-only economic alert when a functional recheck is on", async () => {
		const db = getTestDb();
		const fixture = await seedWatch(db);
		const result = await scanWatchedApprovedModels(db, {
			organizationId: fixture.organizationId,
			trigger: "scheduled",
		});
		expect(result.alertsCreated).toBe(0);
		expect(await db.collection(DRIFT_ALERTS_COLLECTION).countDocuments({
			organizationId: fixture.organizationId,
			type: "economic",
		})).toBe(0);
	});

	it("alerts only when the completed run holds functionality and projects savings", async () => {
		const db = getTestDb();
		const fixture = await seedWatch(db);
		const held = await runFunctionalDriftChecks(db, {
			organizationId: fixture.organizationId,
			execute: async (_db, _org, input) => outcome(input.modelIds, 0.89),
		});
		expect(held.runs).toBe(1);
		expect(held.alertsCreated).toBe(1);
		const alert = await db.collection(DRIFT_ALERTS_COLLECTION).findOne({
			organizationId: fixture.organizationId,
		});
		expect(alert?.dedupeKey.startsWith("economic-functional:")).toBe(true);
		expect(alert?.alternativeModelId).toBe(fixture.challengerId.toString());
		expect(alert?.functionalComparison?.metrics).toEqual([
			expect.objectContaining({ name: "accuracy", approvedModel: 0.9, challenger: 0.89 }),
		]);
		expect(alert?.reBenchmarkId).toBeInstanceOf(ObjectId);

		await db.collection(DRIFT_ALERTS_COLLECTION).deleteMany({ organizationId: fixture.organizationId });
		// The platform allows benchmarks weekly, so a re-check a day later waits.
		const early = await runFunctionalDriftChecks(db, {
			organizationId: fixture.organizationId,
			now: new Date(Date.now() + 86_400_000),
			execute: async () => {
				throw new Error("should not submit");
			},
		});
		expect(early.runs).toBe(0);

		const dropped = await runFunctionalDriftChecks(db, {
			organizationId: fixture.organizationId,
			now: new Date(Date.now() + 7.01 * 86_400_000),
			execute: async (_db, _org, input) => outcome(input.modelIds, 0.5),
		});
		expect(dropped).toEqual({ runs: 1, alertsCreated: 0 });
	});

	it("skips the run when the credit estimate is above the cap", async () => {
		const db = getTestDb();
		const fixture = await seedWatch(db);
		await db.collection(DRIFT_CONFIGS_COLLECTION).updateOne(
			{ organizationId: fixture.organizationId },
			{ $set: { maxCreditsPerRun: 0 } },
		);
		let called = false;
		const result = await runFunctionalDriftChecks(db, {
			organizationId: fixture.organizationId,
			execute: async () => {
				called = true;
				throw new Error("should not submit");
			},
		});
		expect(called).toBe(false);
		expect(result.runs).toBe(0);
	});
});

function outcome(modelIds: string[], challengerScore: number) {
	const summary: BenchmarkSummary = {
		modelResults: modelIds.map((id, index) => ({
			modelId: new ObjectId(id),
			scores: { accuracy: index === 0 ? 0.9 : challengerScore },
			rank: index + 1,
		})),
	};
	return {
		benchmarkId: new ObjectId().toString(),
		status: "completed",
		summary,
		runCosts: Object.fromEntries(modelIds.map((id, index) => [id, index === 0 ? 0.02 : 0.008])),
	};
}

async function seedWatch(db: ReturnType<typeof getTestDb>) {
	const organizationId = new ObjectId();
	const teamId = new ObjectId();
	const projectId = new ObjectId();
	const benchmarkId = new ObjectId();
	const datasetId = new ObjectId();
	const currentId = new ObjectId();
	const challengerId = new ObjectId();
	const providerId = new ObjectId();
	const now = new Date();
	await db.collection("organizations").insertOne({
		_id: organizationId,
		name: "Drift test",
		plan: "business",
	});
	// Drift monitoring is a release flag: off for every plan until turned on for the organisation.
	await db.collection("systemConfig").insertOne({
		key: "enableDriftMonitoring",
		value: true,
		valueType: "boolean",
		scope: "org",
		scopeId: organizationId.toString(),
	});
	const model = (id: ObjectId, name: string, price: number) => ({
		_id: id,
		providerId,
		identifier: name.toLowerCase(),
		displayName: name,
		capabilities: ["chat"],
		contextWindow: 32_000,
		pricing: { input1kTokens: price, output1kTokens: price, currency: "USD" },
		leaderboardScores: {},
		deploymentOptions: ["api"],
		compliance: { hipaa: true, gdpr: true, soc2: true, dataResidency: ["us"] },
		status: "active",
		dataQuality: "complete",
		createdAt: now,
		updatedAt: now,
	});
	await db.collection(STAGED_MODELS_COLLECTION).insertMany([
		model(currentId, "Current", 0.01),
		model(challengerId, "Challenger", 0.004),
	]);
	await db.collection("projects").insertOne({
		_id: projectId,
		organizationId,
		teamId,
		name: "Support",
		requirements: { taskType: "chat", compliance: { gdpr: true } },
		visibility: "team",
		createdBy: new ObjectId(),
		createdAt: now,
		updatedAt: now,
	});
	await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
		datasetId,
		organizationId,
		version: 1,
		samples: [{ input: "Hi", expectedOutput: "Hello" }],
	});
	await db.collection("benchmarks").insertOne({
		_id: benchmarkId,
		organizationId,
		teamId,
		projectId,
		name: "Support benchmark",
		status: "completed",
		modelIds: [currentId],
		createdBy: new ObjectId(),
		approvedModel: {
			modelId: currentId.toString(),
			tier: "balanced",
			acceptedAt: now,
			acceptedBy: new ObjectId(),
		},
		canonicalDataset: { datasetId, datasetVersion: 1, linkedAt: now, linkedBy: new ObjectId() },
		driftWatch: { enabled: true, types: ["economic"] },
		config: { metrics: ["accuracy"], runsPerSample: 1 },
		createdAt: now,
		updatedAt: now,
	});
	await db.collection("billingAccounts").insertOne({ organizationId, creditBalance: 99 });
	await db.collection(DRIFT_CONFIGS_COLLECTION).insertOne({
		organizationId,
		enabled: true,
		schedule: "daily",
		economicSavingsThresholdPercent: 15,
		notifyInApp: true,
		publishFunctionalAlerts: true,
		createdAt: now,
		updatedAt: now,
	});
	await new WorkloadProfileRepository(db, organizationId).upsert({
		scope: "project",
		projectId: projectId.toString(),
		name: "Support traffic",
		scenarios: {
			base: {
				requestsPerPeriod: 10_000,
				requestPeriod: "month",
				inputTokensPerRequest: 1_000,
				outputTokensPerRequest: 250,
				daysPerMonth: 30,
			},
		},
	}, new ObjectId());
	return { organizationId, challengerId, currentId };
}
