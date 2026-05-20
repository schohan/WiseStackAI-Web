import { type Db, ObjectId } from "mongodb";
import { PRESETS_COLLECTION } from "../presets/preset.schema";
import {
	DRIFT_ALERTS_COLLECTION,
	type DriftAlertDocument,
	type DriftAlertSummary,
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

		const presetIds = [
			...new Set(
				alerts
					.map((a) => a.presetId)
					.filter((id): id is ObjectId => id != null),
			),
		];

		const presetNames = new Map<string, string>();
		if (presetIds.length > 0) {
			const presets = await this.db
				.collection<{ _id: ObjectId; name: string }>(PRESETS_COLLECTION)
				.find({ _id: { $in: presetIds }, organizationId: this.orgId })
				.project({ name: 1 })
				.toArray();
			for (const preset of presets) {
				presetNames.set(preset._id.toString(), preset.name);
			}
		}

		return alerts.map((alert) => ({
			alertId: alert._id.toString(),
			type: alert.type,
			severity: alert.severity,
			status: alert.status,
			presetId: alert.presetId?.toString(),
			presetName: alert.presetId
				? presetNames.get(alert.presetId.toString())
				: undefined,
			message: ALERT_TYPE_LABELS[alert.type] ?? "Drift detected on a watched scenario",
			detectedAt: alert.detectedAt.toISOString(),
		}));
	}
}
