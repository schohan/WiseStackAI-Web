import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { EVALUATIONS_COLLECTION, type EvaluationDocument } from "../../../evaluations/workflows/runs/evaluation.schema";
import { EvaluationService } from "../../../evaluations/workflows/runs/evaluation.service";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { DriftRepository } from "./drift.repository";
import type { DriftAlertDocument, DriftAlertStatus } from "./drift.schema";

interface DriftContext {
	actorId: ObjectId;
	headers: Headers;
}

export class DriftService {
	private repo: DriftRepository;
	private audit: AuditLogRepository;

	constructor(
		private db: Db,
		private orgId: ObjectId,
	) {
		this.repo = new DriftRepository(db, orgId);
		this.audit = new AuditLogRepository(db);
	}

	async transition(
		id: ObjectId,
		input: { status: Extract<DriftAlertStatus, "acknowledged" | "dismissed">; reason?: string },
		ctx: DriftContext,
	): Promise<DriftAlertDocument> {
		const before = await this.requireAlert(id);
		if (input.status === "dismissed" && !input.reason?.trim()) {
			throw new Error("A dismissal reason is required");
		}
		const now = new Date();
		const patch: Partial<DriftAlertDocument> = input.status === "acknowledged"
			? { status: input.status, acknowledgedBy: ctx.actorId, acknowledgedAt: now }
			: { status: input.status, dismissReason: input.reason!.trim(), dismissedBy: ctx.actorId, dismissedAt: now };
		const alert = await this.repo.updateAlert(id, patch);
		if (!alert) throw new Error("Drift alert not found");
		const action = input.status === "acknowledged"
			? "drift.alert.acknowledge"
			: "drift.alert.dismiss";
		await this.audit.log(createAuditEntry({
			organizationId: this.orgId,
			actor: { userId: ctx.actorId, type: "user" },
			action,
			resourceType: "drift_alert",
			resourceId: id,
			before: { status: before.status },
			after: { status: alert.status, reason: alert.dismissReason },
			headers: ctx.headers,
		}));
		await this.publishLifecycle(alert, input.status === "acknowledged" ? "drift.alert.acknowledged" : "drift.alert.dismissed");
		return alert;
	}

	async addChallenger(id: ObjectId, ctx: DriftContext): Promise<DriftAlertDocument> {
		const alert = await this.requireAlert(id);
		if (!alert.alternativeModelId || !ObjectId.isValid(alert.alternativeModelId)) {
			throw new Error("This alert has no eligible challenger");
		}
		await this.db.collection(EVALUATIONS_COLLECTION).updateOne(
			{ _id: alert.evaluationId, organizationId: this.orgId },
			{ $addToSet: { shortlistedModelIds: alert.alternativeModelId } },
		);
		const updated = await this.repo.updateAlert(id, {
			challengerAddedBy: ctx.actorId,
			challengerAddedAt: new Date(),
			status: alert.status === "new" ? "acknowledged" : alert.status,
		});
		if (!updated) throw new Error("Drift alert not found");
		await this.audit.log(createAuditEntry({
			organizationId: this.orgId,
			actor: { userId: ctx.actorId, type: "user" },
			action: "drift.alert.challenger_add",
			resourceType: "drift_alert",
			resourceId: id,
			after: { alternativeModelId: alert.alternativeModelId, evaluationId: alert.evaluationId.toString() },
			headers: ctx.headers,
		}));
		await this.publishLifecycle(updated, "drift.alert.challenger_added");
		return updated;
	}

	async triggerReEvaluation(id: ObjectId, ctx: DriftContext): Promise<{
		alert: DriftAlertDocument;
		evaluation?: EvaluationDocument;
		prefill?: { workspaceId?: string; modelIds: string[]; triggeredByDriftAlertId: string };
	}> {
		const alert = await this.requireAlert(id);
		const source = await this.db.collection<EvaluationDocument>(EVALUATIONS_COLLECTION)
			.findOne({ _id: alert.evaluationId, organizationId: this.orgId });
		if (!source) throw new Error("Watched evaluation not found");
		const modelIds = [alert.currentModelId, alert.alternativeModelId]
			.filter((value): value is string => Boolean(value && ObjectId.isValid(value)));
		if (modelIds.length < 2) throw new Error("A valid challenger is required for re-evaluation");
		if (!source.canonicalDataset) {
			return {
				alert,
				prefill: {
					workspaceId: alert.presetId?.toString(),
					modelIds,
					triggeredByDriftAlertId: id.toString(),
				},
			};
		}
		const evaluations = new EvaluationService(this.db, this.orgId);
		const evaluation = await evaluations.createEvaluation({
			teamId: source.teamId.toString(),
			presetId: alert.presetId?.toString(),
			name: `${source.name} — drift re-evaluation`,
			description: `Triggered by drift alert ${id.toString()}`,
			datasetId: source.canonicalDataset.datasetId.toString(),
			datasetVersion: source.canonicalDataset.datasetVersion,
			modelIds,
			triggeredByDriftAlertId: id.toString(),
			runTrigger: "drift",
			definitionId: source._id.toString(),
			runMode: source.runMode ?? "full",
			evaluationPreset: source.evaluationPreset ?? "balanced",
			config: source.config ?? source.defaultConfig ?? { metrics: ["accuracy"], runsPerSample: 1 },
		}, ctx);
		await evaluations.runEvaluation(evaluation._id, ctx);
		const updated = await this.repo.updateAlert(id, {
			status: "re_evaluating",
			reEvaluationId: evaluation._id,
		});
		if (!updated) throw new Error("Drift alert not found");
		await this.audit.log(createAuditEntry({
			organizationId: this.orgId,
			actor: { userId: ctx.actorId, type: "user" },
			action: "drift.alert.re_evaluate",
			resourceType: "drift_alert",
			resourceId: id,
			after: { reEvaluationId: evaluation._id.toString() },
			headers: ctx.headers,
		}));
		await this.publishLifecycle(updated, "drift.alert.re_evaluation_started");
		return { alert: updated, evaluation };
	}

	private async requireAlert(id: ObjectId): Promise<DriftAlertDocument> {
		const alert = await this.repo.findAlertById(id);
		if (!alert) throw new Error("Drift alert not found");
		return alert;
	}

	private async publishLifecycle(
		alert: DriftAlertDocument,
		eventType: "drift.alert.acknowledged" | "drift.alert.dismissed" | "drift.alert.challenger_added" | "drift.alert.re_evaluation_started",
	): Promise<void> {
		await new NotificationService(this.db, this.orgId).publish({
			eventType,
			title: "Drift alert updated",
			message: alert.message,
			href: alert.presetId ? `/app/workspaces/${alert.presetId}/evaluations/${alert.evaluationId}?driftAlert=${alert._id}` : "/app/workspaces",
			severity: alert.severity,
			inApp: false,
			data: { alertId: alert._id.toString(), status: alert.status },
		});
	}
}
