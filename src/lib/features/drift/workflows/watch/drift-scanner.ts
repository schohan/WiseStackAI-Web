import { complianceGaps } from "../../../../find/model-filter";
import { filterByOrgAccess } from "../../../../modules/model-access/model-access";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { projectCost } from "../../../finops/workflows/portfolio/cost-projection";
import { WorkloadProfileRepository } from "../../../finops/workflows/portfolio/workload-profile.repository";
import {
	STAGED_MODELS_COLLECTION,
	type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { uniqueIds, projectOwnerFor } from "../../../../modules/notification/notification-recipients";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { ComplianceService } from "../../../../modules/compliance/compliance.service";
import { isFunctionalRecheckEnabled } from "../../../benchmarks/workflows/runs/benchmark-governance.schema";
import { getDriftAccess } from "./drift-access";
import {
	BENCHMARKS_COLLECTION,
	type BenchmarkDocument,
} from "../../../benchmarks/workflows/runs/benchmark.schema";
import { PROJECTS_COLLECTION, type ProjectDocument, type ProjectRequirements } from "../../../../modules/projects/project.schema";
import { FIND_ROUTES } from "../../../../find/routes";
import { DriftRepository } from "./drift.repository";
import {
	DRIFT_WATCH_SNAPSHOTS_COLLECTION,
	type DriftAlertDocument,
	type DriftEligibilityEvidence,
	type DriftPriceSnapshot,
	type DriftWatchSnapshotDocument,
} from "./drift.schema";

export interface DriftScanResult {
	watchesScanned: number;
	alertsCreated: number;
	trigger: "scheduled" | "registry_refresh" | "manual";
}

export async function scanWatchedApprovedModels(
	db: Db,
	options: {
		organizationId?: ObjectId;
		trigger: DriftScanResult["trigger"];
		headers?: Headers;
	},
): Promise<DriftScanResult> {
	const filter: Record<string, unknown> = {
		"driftWatch.enabled": true,
		approvedModel: { $exists: true },
		// A replaced approval's watch moves to the approval that replaced it.
		"approvedModel.supersededAt": { $exists: false },
		status: { $ne: "archived" },
	};
	if (options.organizationId) filter.organizationId = options.organizationId;
	const watches = await db
		.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
		.find(filter)
		.toArray();
	let alertsCreated = 0;

	for (const watch of watches) {
		if (!watch.approvedModel) continue;
		if (!(await getDriftAccess(db, watch.organizationId)).featureEnabled) continue;
		const repo = new DriftRepository(db, watch.organizationId);
		const config = await repo.getConfig();
		if (!config.enabled) continue;
		const model = await findModel(db, watch.approvedModel.modelId);
		if (!model) continue;
		const project = watch.projectId
			? await db.collection<ProjectDocument>(PROJECTS_COLLECTION).findOne({
					_id: watch.projectId,
					organizationId: watch.organizationId,
				})
			: null;
		// An archived project pauses its watches; a deleted one has nowhere to show them.
		if (watch.projectId && (!project || project.status === "archived")) continue;
		const profile = await new WorkloadProfileRepository(db, watch.organizationId)
			.findEffective({ teamId: watch.teamId, projectId: watch.projectId });
		const previous = await db
			.collection<DriftWatchSnapshotDocument>(DRIFT_WATCH_SNAPSHOTS_COLLECTION)
			.findOne({ organizationId: watch.organizationId, benchmarkId: watch._id });
		const types = new Set(watch.driftWatch?.types ?? []);
		const common = buildCommon(watch, model, profile);

		if (previous && types.has("pricing") && priceChanged(previous.pricing, model.pricing)) {
			alertsCreated += await createAlert(db, repo, {
				...common,
				type: "pricing",
				severity: "warning",
				message: `Registry pricing changed for ${model.displayName}.`,
				dedupeKey: `pricing:${watch._id}:${model.updatedAt.toISOString()}`,
				priceSnapshots: {
					baseline: priceSnapshot(model, previous.pricing, previous.capturedAt),
					current: priceSnapshot(model),
				},
				eligibilityEvidence: [],
				compliance: { before: previous.compliance, current: model.compliance },
			}, config.notifyInApp);
		}

		if (types.has("deprecation") && model.status === "deprecated") {
			alertsCreated += await createAlert(db, repo, {
				...common,
				type: "deprecation",
				severity: "critical",
				message: `${model.displayName} is deprecated in the model registry.`,
				dedupeKey: `deprecation:${watch._id}:${model._id}`,
				priceSnapshots: { current: priceSnapshot(model) },
				eligibilityEvidence: [],
				compliance: { before: previous?.compliance, current: model.compliance },
			}, config.notifyInApp);
		}

		if (previous && types.has("capability") && JSON.stringify(previous.capabilities) !== JSON.stringify(model.capabilities)) {
			alertsCreated += await createAlert(db, repo, {
				...common,
				type: "capability",
				severity: "warning",
				message: `Registry capabilities changed for ${model.displayName}.`,
				dedupeKey: `capability:${watch._id}:${model.updatedAt.toISOString()}`,
				priceSnapshots: { current: priceSnapshot(model) },
				eligibilityEvidence: [],
				compliance: { before: previous.compliance, current: model.compliance },
			}, config.notifyInApp);
		}

		if (previous && types.has("terms") && JSON.stringify(previous.compliance) !== JSON.stringify(model.compliance)) {
			alertsCreated += await createAlert(db, repo, {
				...common,
				type: "terms",
				severity: "critical",
				message: `Compliance or residency data changed for ${model.displayName}.`,
				dedupeKey: `terms:${watch._id}:${model.updatedAt.toISOString()}`,
				priceSnapshots: { current: priceSnapshot(model) },
				eligibilityEvidence: complianceEvidence(project?.requirements, model),
				compliance: { before: previous.compliance, current: model.compliance },
			}, config.notifyInApp);
		}

		if (types.has("economic") || types.has("new_model")) {
			const alternatives = await db.collection<ModelDocument>(STAGED_MODELS_COLLECTION)
				.find({ _id: { $ne: model._id }, status: "active" })
				.limit(500)
				.toArray();
			const policyAllowed = await new ComplianceService(db, watch.organizationId)
				.filterModels(alternatives);
			const orgAllowed = await filterByOrgAccess(db, watch.organizationId, policyAllowed.allowed);
			const eligible = orgAllowed
				.map((candidate) => ({
					candidate,
					evidence: eligibilityEvidence(project?.requirements, candidate),
				}))
				.filter((entry) => entry.evidence.every((item) => item.eligible))
			if (types.has("new_model") && previous) {
				const newest = eligible
					.filter(({ candidate }) => candidate.createdAt > previous.capturedAt)
					.sort((a, b) => b.candidate.createdAt.getTime() - a.candidate.createdAt.getTime())[0];
				if (newest) {
					alertsCreated += await createAlert(db, repo, {
						...common,
						type: "new_model",
						severity: "info",
						alternativeModelId: newest.candidate._id.toString(),
						message: `${newest.candidate.displayName} was added to the registry and meets current requirements.`,
						dedupeKey: `new_model:${watch._id}:${newest.candidate._id}`,
						priceSnapshots: {
							current: priceSnapshot(model),
							alternative: priceSnapshot(newest.candidate),
						},
						eligibilityEvidence: newest.evidence,
						compliance: { current: model.compliance, alternative: newest.candidate.compliance },
					}, config.notifyInApp);
				}
			}
			const publishFunctional = config.publishFunctionalAlerts === true
				&& isFunctionalRecheckEnabled(watch.driftWatch);
			if (types.has("economic") && profile && !publishFunctional) {
				const currentPrice = blended(model);
				const best = eligible
					.map((entry) => ({ ...entry, price: blended(entry.candidate) }))
					.filter((entry): entry is typeof entry & { price: number } => entry.price != null)
					.sort((a, b) => a.price - b.price)[0];
				if (best && currentPrice != null && best.price < currentPrice) {
					const savings = savingsFor(model, best.candidate, profile.scenarios.base);
					if (savings && savings.percent >= config.economicSavingsThresholdPercent) {
						alertsCreated += await createAlert(db, repo, {
							...common,
							type: "economic",
							severity: savings.percent >= 30 ? "warning" : "info",
							alternativeModelId: best.candidate._id.toString(),
							message: `${best.candidate.displayName} is eligible and projected ${savings.percent}% cheaper for ${profile.name}.`,
							dedupeKey: `economic:${watch._id}:${best.candidate._id}:${Math.round(savings.percent)}`,
							priceSnapshots: { current: priceSnapshot(model), alternative: priceSnapshot(best.candidate) },
							projectedSavings: savings,
							eligibilityEvidence: best.evidence,
							compliance: { current: model.compliance, alternative: best.candidate.compliance },
						}, config.notifyInApp);
					}
				}
			}
		}

		await db.collection(DRIFT_WATCH_SNAPSHOTS_COLLECTION).updateOne(
			{ organizationId: watch.organizationId, benchmarkId: watch._id },
			{ $set: {
				modelId: watch.approvedModel.modelId,
				pricing: model.pricing,
				status: model.status,
				capabilities: model.capabilities,
				compliance: model.compliance,
				dataQuality: model.dataQuality,
				capturedAt: new Date(),
			}, $setOnInsert: { organizationId: watch.organizationId, benchmarkId: watch._id } },
			{ upsert: true },
		);
	}
	return { watchesScanned: watches.length, alertsCreated, trigger: options.trigger };
}

async function findModel(db: Db, id: string): Promise<ModelDocument | null> {
	const query = ObjectId.isValid(id)
		? { $or: [{ _id: new ObjectId(id) }, { identifier: id }, { modelSlug: id }] }
		: { $or: [{ identifier: id }, { modelSlug: id }, { identifier: id.split("/").pop() }] };
	return db.collection<ModelDocument>(STAGED_MODELS_COLLECTION).findOne(query);
}

function buildCommon(
	watch: BenchmarkDocument,
	model: ModelDocument,
	profile: Awaited<ReturnType<WorkloadProfileRepository["findEffective"]>>,
) {
	return {
		organizationId: watch.organizationId,
		benchmarkId: watch._id,
		teamId: watch.teamId,
		projectId: watch.projectId,
		...(watch.scenarioId ? { scenarioId: watch.scenarioId } : {}),
		currentModelId: watch.approvedModel!.modelId,
		confidence: model.dataQuality === "complete" ? 0.95 : model.dataQuality === "partial" ? 0.75 : 0.5,
		dataQuality: model.dataQuality,
		workloadProfile: profile ? {
			profileId: profile._id,
			name: profile.name,
			scenario: profile.scenarios.base,
		} : undefined,
		detectedAt: new Date(),
	};
}

function priceSnapshot(model: ModelDocument, pricing = model.pricing, capturedAt = new Date()): DriftPriceSnapshot {
	return { modelId: model._id.toString(), pricing, capturedAt, source: "model_registry" };
}

function priceChanged(a: ModelDocument["pricing"], b: ModelDocument["pricing"]): boolean {
	return a.input1kTokens !== b.input1kTokens || a.output1kTokens !== b.output1kTokens || a.currency !== b.currency;
}

function blended(model: ModelDocument): number | null {
	const input = model.pricing?.input1kTokens;
	const output = model.pricing?.output1kTokens;
	return Number.isFinite(input) && Number.isFinite(output) ? input + output : null;
}

export function eligibilityEvidence(requirements: ProjectRequirements | undefined, model: ModelDocument): DriftEligibilityEvidence[] {
	if (!requirements) return [{ requirement: "registry_active", eligible: model.status === "active", actual: model.status, expected: "active" }];
	const evidence: DriftEligibilityEvidence[] = [
		{ requirement: "registry_active", eligible: model.status === "active", actual: model.status, expected: "active" },
	];
	if (requirements.minContextWindow != null) evidence.push({
		requirement: "context_window",
		eligible: model.contextWindow >= requirements.minContextWindow,
		actual: model.contextWindow,
		expected: requirements.minContextWindow,
	});
	evidence.push(...complianceEvidence(requirements, model));
	if (requirements.providers?.excluded?.length) evidence.push({
		requirement: "provider_not_excluded",
		eligible: !requirements.providers.excluded.includes(model.providerId.toString()),
		actual: model.providerId.toString(),
		expected: requirements.providers.excluded,
	});
	return evidence;
}

function complianceEvidence(requirements: ProjectRequirements | undefined, model: ModelDocument): DriftEligibilityEvidence[] {
	const c = requirements?.compliance;
	if (!c) return [];
	const evidence: DriftEligibilityEvidence[] = [];
	for (const key of ["hipaa", "gdpr", "soc2"] as const) {
		if (c[key]) evidence.push({ requirement: key, eligible: model.compliance[key], actual: model.compliance[key], expected: true });
	}
	if (c.dataResidency?.length) evidence.push({
		requirement: "data_residency",
		eligible: complianceGaps(model.compliance, { dataResidency: c.dataResidency }).length === 0,
		actual: model.compliance.dataResidency,
		expected: c.dataResidency,
	});
	return evidence;
}

export function savingsFor(
	current: ModelDocument,
	alternative: ModelDocument,
	workload?: import("../../../finops/workflows/portfolio/cost-projection.schema").WorkloadScenario,
) {
	if (!workload) return null;
	const currentCost = projectCost(workload, {
		inputUsdPer1kTokens: current.pricing.input1kTokens,
		outputUsdPer1kTokens: current.pricing.output1kTokens,
		currency: current.pricing.currency,
	});
	const alternativeCost = projectCost(workload, {
		inputUsdPer1kTokens: alternative.pricing.input1kTokens,
		outputUsdPer1kTokens: alternative.pricing.output1kTokens,
		currency: alternative.pricing.currency,
	});
	if (currentCost.projectedMonthlyCostUsd == null || alternativeCost.projectedMonthlyCostUsd == null ||
		currentCost.projectedMonthlyCostUsd <= 0) return null;
	const monthlyUsd = Math.max(0, (currentCost.projectedMonthlyCostUsd ?? 0) - (alternativeCost.projectedMonthlyCostUsd ?? 0));
	const percent = monthlyUsd / currentCost.projectedMonthlyCostUsd * 100;
	return { monthlyUsd, annualUsd: monthlyUsd * 12, percent: Math.round(percent * 10) / 10 };
}

export async function createAlert(
	db: Db,
	repo: DriftRepository,
	input: Omit<DriftAlertDocument, "_id" | "createdAt" | "updatedAt" | "status">,
	inApp: boolean,
	/** Who turned a comparison watch on; a benchmark watch's is read from the benchmark. */
	watcherId?: ObjectId,
): Promise<number> {
	const result = await repo.upsertDetectedAlert(input);
	if (!result.created) return 0;
	const alert = result.alert;
	const href = FIND_ROUTES.driftAlert({ id: alert._id.toString(), projectId: alert.projectId?.toString() });
	// The project owner and whoever turned drift watch on, when the org sends drift alerts in-app.
	const watched = inApp && alert.benchmarkId
		? await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).findOne(
				{ _id: alert.benchmarkId, organizationId: alert.organizationId },
				{ projection: { driftWatch: 1 } },
			)
		: null;
	const recipients = inApp
		? uniqueIds([...(await projectOwnerFor(db, alert.organizationId, alert.projectId)), watched?.driftWatch?.enabledBy, watcherId])
		: [];
	await new NotificationService(db, alert.organizationId).publish({
		eventType: "drift.alert.created",
		title: alert.type === "new_model" ? "New model found" : "Drift detected",
		message: alert.message,
		href,
		severity: alert.severity,
		recipients,
		data: {
			alertId: alert._id.toString(),
			benchmarkId: alert.benchmarkId?.toString(),
			quickCompareId: alert.quickCompareId?.toString(),
			projectId: alert.projectId?.toString(),
		},
	});
	await new AuditLogRepository(db).log(createAuditEntry({
		organizationId: alert.organizationId,
		actor: { userId: null, type: "system" },
		action: "drift.alert.create",
		resourceType: "drift_alert",
		resourceId: alert._id,
		after: {
			type: alert.type,
			severity: alert.severity,
			source: alert.source ?? "benchmark",
			benchmarkId: alert.benchmarkId?.toString(),
			quickCompareId: alert.quickCompareId?.toString(),
		},
		headers: new Headers(),
	}));
	return 1;
}
