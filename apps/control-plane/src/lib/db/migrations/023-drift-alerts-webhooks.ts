import type { Db } from "mongodb";
import type { Migration } from "../migration-runner.js";
import {
	DRIFT_ALERTS_COLLECTION,
	DRIFT_CONFIGS_COLLECTION,
	DRIFT_WATCH_SNAPSHOTS_COLLECTION,
} from "../../features/drift/workflows/watch/drift.schema.js";
import { NOTIFICATIONS_COLLECTION } from "../../modules/notification/notification.service.js";
import {
	WEBHOOKS_COLLECTION,
	WEBHOOK_DELIVERIES_COLLECTION,
} from "../../modules/webhook/webhook.schema.js";

export const migration023DriftAlertsWebhooks: Migration = {
	name: "drift-alerts-webhooks",
	version: 23,
	async up(db: Db): Promise<void> {
		await db.collection(DRIFT_ALERTS_COLLECTION).createIndex(
			{ organizationId: 1, status: 1, detectedAt: -1 },
			{ name: "driftAlerts_org_status_detected" },
		);
		await db.collection(DRIFT_ALERTS_COLLECTION).createIndex(
			{ organizationId: 1, dedupeKey: 1 },
			{ unique: true, name: "driftAlerts_org_dedupe" },
		);
		await db.collection(DRIFT_CONFIGS_COLLECTION).createIndex(
			{ organizationId: 1 },
			{ unique: true, name: "driftConfigs_org" },
		);
		await db.collection(DRIFT_WATCH_SNAPSHOTS_COLLECTION).createIndex(
			{ organizationId: 1, evaluationId: 1 },
			{ unique: true, name: "driftWatchSnapshots_org_evaluation" },
		);
		await db.collection(WEBHOOKS_COLLECTION).createIndex(
			{ organizationId: 1, active: 1 },
			{ name: "webhooks_org_active" },
		);
		await db.collection(WEBHOOK_DELIVERIES_COLLECTION).createIndex(
			{ organizationId: 1, webhookId: 1, createdAt: -1 },
			{ name: "webhookDeliveries_org_webhook_created" },
		);
		await db.collection(WEBHOOK_DELIVERIES_COLLECTION).createIndex(
			{ status: 1, nextRetryAt: 1 },
			{ name: "webhookDeliveries_retry" },
		);
		await db.collection(NOTIFICATIONS_COLLECTION).createIndex(
			{ organizationId: 1, userId: 1, createdAt: -1 },
			{ name: "notifications_org_user_created" },
		);

		const permissionIds = await db.collection("permissions")
			.find({ key: { $in: ["drift.view", "drift.configure"] } })
			.toArray();
		const byKey = new Map(permissionIds.map((permission) => [permission.key, permission._id]));
		const roles = await db.collection("roles").find({
			name: { $in: ["org_admin", "org_member", "team_admin", "team_member", "viewer"] },
		}).toArray();
		for (const role of roles) {
			const keys = role.name === "org_admin"
				? ["drift.view", "drift.configure"]
				: ["drift.view"];
			for (const key of keys) {
				const permissionId = byKey.get(key);
				if (!permissionId) continue;
				await db.collection("rolePermissions").updateOne(
					{ roleId: role._id, permissionId },
					{ $setOnInsert: { roleId: role._id, permissionId } },
					{ upsert: true },
				);
			}
			if (role.name !== "org_admin") {
				const configurePermissionId = byKey.get("drift.configure");
				if (configurePermissionId) {
					await db.collection("rolePermissions").deleteOne({
						roleId: role._id,
						permissionId: configurePermissionId,
					});
				}
			}
		}
	},
};
