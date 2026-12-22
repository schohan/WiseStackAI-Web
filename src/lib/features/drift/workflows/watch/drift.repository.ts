import { type Db, ObjectId } from "mongodb";
import { PROJECTS_COLLECTION } from "../../../../modules/projects/project.schema";
import {
	DEFAULT_DRIFT_SCHEDULE,
	DRIFT_ALERTS_COLLECTION,
	DRIFT_CONFIGS_COLLECTION,
	type DriftAlertDocument,
	type DriftAlertSummary,
	type DriftConfigDocument,
} from "./drift.schema";

const ALERT_TYPE_LABELS: Record<string, string> = {
	economic: "A cheaper alternative may be available",
	pricing: "Pricing changed on a watched model",
	capability: "Capability or benchmark shift detected",
	deprecation: "A watched model is being deprecated",
	terms: "Terms or compliance posture changed",
	workload: "Scores declined on your canonical dataset",
	new_model: "A new model may fit this scenario",
};

export class DriftRepository {
	constructor(
		private db: Db,
		private orgId: ObjectId,
	) {}

	async listRecentAlerts(limit = 5): Promise<DriftAlertSummary[]> {
		const alerts = await this.db
			.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
			.find({
				organizationId: this.orgId,
				status: { $in: ["new", "acknowledged"] },
			})
			.sort({ detectedAt: -1 })
			.limit(limit)
			.toArray();

		if (alerts.length === 0) return [];

		const projectIds = [
			...new Set(
				alerts
					.map((a) => a.projectId)
					.filter((id): id is ObjectId => id != null),
			),
		];

		const projectNames = new Map<string, string>();
		if (projectIds.length > 0) {
			const projects = await this.db
				.collection<{ _id: ObjectId; name: string }>(PROJECTS_COLLECTION)
				.find({ _id: { $in: projectIds }, organizationId: this.orgId })
				.project({ name: 1 })
				.toArray();
			for (const project of projects) {
				projectNames.set(project._id.toString(), project.name);
			}
		}

		return alerts.map((alert) => ({
			alertId: alert._id.toString(),
			type: alert.type,
			severity: alert.severity,
			status: alert.status,
			benchmarkId: alert.benchmarkId?.toString(),
			projectId: alert.projectId?.toString(),
			projectName: alert.projectId
				? projectNames.get(alert.projectId.toString())
				: undefined,
			scenarioId: alert.scenarioId ?? null,
			message: alert.message ?? ALERT_TYPE_LABELS[alert.type] ?? "Drift detected on a watched scenario",
			alternativeModelId: alert.alternativeModelId,
			projectedSavings: alert.projectedSavings,
			detectedAt: alert.detectedAt.toISOString(),
		}));
	}

	async listAlerts(options?: {
		status?: DriftAlertDocument["status"];
		type?: DriftAlertDocument["type"];
		limit?: number;
	}): Promise<DriftAlertDocument[]> {
		const filter: Record<string, unknown> = { organizationId: this.orgId };
		if (options?.status) filter.status = options.status;
		if (options?.type) filter.type = options.type;
		return this.db
			.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
			.find(filter)
			.sort({ detectedAt: -1 })
			.limit(Math.min(options?.limit ?? 50, 100))
			.toArray();
	}

	async findAlertById(id: ObjectId): Promise<DriftAlertDocument | null> {
		return this.db
			.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
			.findOne({ _id: id, organizationId: this.orgId });
	}

	/** Open alerts on a project's approved models (not its model choices), newest first. */
	async openBenchmarkAlerts(projectId: ObjectId): Promise<DriftAlertDocument[]> {
		return this.db
			.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
			.find({
				organizationId: this.orgId,
				projectId,
				benchmarkId: { $exists: true },
				status: { $in: ["new", "acknowledged"] },
			})
			.sort({ detectedAt: -1 })
			.limit(100)
			.toArray();
	}

	async upsertDetectedAlert(
		input: Omit<DriftAlertDocument, "_id" | "createdAt" | "updatedAt" | "status">,
	): Promise<{ alert: DriftAlertDocument; created: boolean }> {
		const now = new Date();
		const doc = {
			...input,
			organizationId: this.orgId,
			status: "new" as const,
			createdAt: now,
			updatedAt: now,
		};
		const result = await this.db
			.collection(DRIFT_ALERTS_COLLECTION)
			.updateOne(
				{ organizationId: this.orgId, dedupeKey: input.dedupeKey },
				{ $setOnInsert: doc },
				{ upsert: true },
			);
		const alert = await this.db.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
			.findOne({ organizationId: this.orgId, dedupeKey: input.dedupeKey });
		if (!alert) throw new Error("Failed to persist drift alert");
		return { alert, created: result.upsertedCount === 1 };
	}

	async updateAlert(
		id: ObjectId,
		set: Partial<DriftAlertDocument>,
	): Promise<DriftAlertDocument | null> {
		return this.db
			.collection<DriftAlertDocument>(DRIFT_ALERTS_COLLECTION)
			.findOneAndUpdate(
				{ _id: id, organizationId: this.orgId },
				{ $set: { ...set, updatedAt: new Date() } },
				{ returnDocument: "after" },
			);
	}

	/** The org's config if it has one. Reading a page must not create it; `getConfig` does. */
	async findConfig(): Promise<DriftConfigDocument | null> {
		return this.db.collection<DriftConfigDocument>(DRIFT_CONFIGS_COLLECTION).findOne({ organizationId: this.orgId });
	}

	async getConfig(): Promise<DriftConfigDocument> {
		const existing = await this.db
			.collection<DriftConfigDocument>(DRIFT_CONFIGS_COLLECTION)
			.findOne({ organizationId: this.orgId });
		if (existing) return existing;
		const now = new Date();
		const doc = {
			organizationId: this.orgId,
			enabled: true,
			schedule: DEFAULT_DRIFT_SCHEDULE,
			economicSavingsThresholdPercent: 15,
			notifyInApp: true,
			createdAt: now,
			updatedAt: now,
		};
		const result = await this.db
			.collection(DRIFT_CONFIGS_COLLECTION)
			.insertOne(doc);
		return { _id: result.insertedId, ...doc };
	}

	async updateConfig(
		patch: Pick<
			DriftConfigDocument,
			"enabled" | "schedule" | "economicSavingsThresholdPercent" | "notifyInApp"
		> & {
			scoreTolerance?: number;
			maxCreditsPerRun?: number | null;
			publishFunctionalAlerts?: boolean;
		},
	): Promise<DriftConfigDocument> {
		await this.getConfig();
		const set: Record<string, unknown> = {
			enabled: patch.enabled,
			schedule: patch.schedule,
			economicSavingsThresholdPercent: patch.economicSavingsThresholdPercent,
			notifyInApp: patch.notifyInApp,
			updatedAt: new Date(),
		};
		const unset: Record<string, ""> = {};
		if (patch.scoreTolerance !== undefined) set.scoreTolerance = patch.scoreTolerance;
		if (patch.publishFunctionalAlerts !== undefined) {
			set.publishFunctionalAlerts = patch.publishFunctionalAlerts;
		}
		if (patch.maxCreditsPerRun === null) unset.maxCreditsPerRun = "";
		else if (patch.maxCreditsPerRun !== undefined) set.maxCreditsPerRun = patch.maxCreditsPerRun;
		const update: Record<string, unknown> = { $set: set };
		if (Object.keys(unset).length > 0) update.$unset = unset;
		return (await this.db
			.collection<DriftConfigDocument>(DRIFT_CONFIGS_COLLECTION)
			.findOneAndUpdate(
				{ organizationId: this.orgId },
				update,
				{ returnDocument: "after" },
			))!;
	}
}
