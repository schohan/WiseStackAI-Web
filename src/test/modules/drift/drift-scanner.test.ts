import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { scanWatchedApprovedModels } from "../../../lib/features/drift/workflows/watch/drift-scanner.js";
import { DRIFT_ALERTS_COLLECTION } from "../../../lib/features/drift/workflows/watch/drift.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";
import { WorkloadProfileRepository } from "../../../lib/features/finops/workflows/portfolio/workload-profile.repository.js";

describe("registry-driven drift scanner", () => {
	beforeAll(setupTestDb);
	afterAll(teardownTestDb);
	beforeEach(clearTestDb);

	it("creates a deduplicated economic alert without charging credits", async () => {
		const db = getTestDb();
		const organizationId = new ObjectId();
		const teamId = new ObjectId();
		const projectId = new ObjectId();
		const benchmarkId = new ObjectId();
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
		await db.collection("benchmarks").insertOne({
			_id: benchmarkId,
			organizationId,
			teamId,
			projectId,
			name: "Support benchmark",
			status: "completed",
			modelIds: [currentId],
			approvedModel: { modelId: currentId.toString(), tier: "balanced", acceptedAt: now, acceptedBy: new ObjectId() },
			driftWatch: { enabled: true, types: ["economic"], functionalRecheck: false },
			createdBy: new ObjectId(),
			createdAt: now,
			updatedAt: now,
		});
		await db.collection("billingAccounts").insertOne({ organizationId, creditBalance: 99 });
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

		const first = await scanWatchedApprovedModels(db, { organizationId, trigger: "scheduled" });
		const second = await scanWatchedApprovedModels(db, { organizationId, trigger: "registry_refresh" });

		expect(first.alertsCreated).toBe(1);
		expect(second.alertsCreated).toBe(0);
		const alert = await db.collection(DRIFT_ALERTS_COLLECTION).findOne({ organizationId });
		expect(alert?.alternativeModelId).toBe(challengerId.toString());
		expect(alert?.eligibilityEvidence).toEqual(expect.arrayContaining([
			expect.objectContaining({ requirement: "gdpr", eligible: true }),
		]));
		expect((await db.collection("billingAccounts").findOne({ organizationId }))?.creditBalance).toBe(99);
	});
});
