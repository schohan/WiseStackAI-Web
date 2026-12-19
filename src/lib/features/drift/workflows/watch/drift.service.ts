import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../../benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkService } from "../../../benchmarks/workflows/runs/benchmark.service";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { FIND_ROUTES } from "../../../../find/routes";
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
		await this.db.collection(BENCHMARKS_COLLECTION).updateOne(
			{ _id: alert.benchmarkId, organizationId: this.orgId },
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
			after: { alternativeModelId: alert.alternativeModelId, benchmarkId: alert.benchmarkId?.toString() },
			headers: ctx.headers,
		}));
		await this.publishLifecycle(updated, "drift.alert.challenger_added");
		return updated;
	}

	async triggerReBenchmark(id: ObjectId, ctx: DriftContext): Promise<{
		alert: DriftAlertDocument;
		benchmark?: BenchmarkDocument;
		prefill?: { projectId?: string; modelIds: string[]; triggeredByDriftAlertId: string };
	}> {
		const alert = await this.requireAlert(id);
		const source = await this.db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
			.findOne({ _id: alert.benchmarkId, organizationId: this.orgId });
		if (!source) throw new Error("Watched benchmark not found");
		const modelIds = [alert.currentModelId, alert.alternativeModelId]
			.filter((value): value is string => Boolean(value && ObjectId.isValid(value)));
		if (modelIds.length < 2) throw new Error("A valid challenger is required for re-benchmark");
		if (!source.canonicalDataset) {
			return {
				alert,
				prefill: {
					projectId: alert.projectId?.toString(),
					modelIds,
					triggeredByDriftAlertId: id.toString(),
				},
			};
		}
		const benchmarks = new BenchmarkService(this.db, this.orgId);
		const benchmark = await benchmarks.createBenchmark({
			teamId: source.teamId.toString(),
			projectId: alert.projectId?.toString(),
			name: `${source.name} — drift re-benchmark`,
			description: `Triggered by drift alert ${id.toString()}`,
			datasetId: source.canonicalDataset.datasetId.toString(),
			datasetVersion: source.canonicalDataset.datasetVersion,
			modelIds,
			triggeredByDriftAlertId: id.toString(),
			runTrigger: "drift",
			definitionId: source._id.toString(),
			runMode: source.runMode ?? "full",
			benchmarkProject: source.benchmarkProject ?? "balanced",
			config: source.config ?? source.defaultConfig ?? { metrics: ["accuracy"], runsPerSample: 1 },
		}, ctx);
		await benchmarks.runBenchmark(benchmark._id, ctx);
		const updated = await this.repo.updateAlert(id, {
			status: "re_evaluating",
			reBenchmarkId: benchmark._id,
		});
		if (!updated) throw new Error("Drift alert not found");
		await this.audit.log(createAuditEntry({
			organizationId: this.orgId,
			actor: { userId: ctx.actorId, type: "user" },
			action: "drift.alert.re_evaluate",
			resourceType: "drift_alert",
			resourceId: id,
			after: { reBenchmarkId: benchmark._id.toString() },
			headers: ctx.headers,
		}));
		await this.publishLifecycle(updated, "drift.alert.re_benchmark_started");
		return { alert: updated, benchmark };
	}

	private async requireAlert(id: ObjectId): Promise<DriftAlertDocument> {
		const alert = await this.repo.findAlertById(id);
		if (!alert) throw new Error("Drift alert not found");
		return alert;
	}

	private async publishLifecycle(
		alert: DriftAlertDocument,
		eventType: "drift.alert.acknowledged" | "drift.alert.dismissed" | "drift.alert.challenger_added" | "drift.alert.re_benchmark_started",
	): Promise<void> {
		await new NotificationService(this.db, this.orgId).publish({
			eventType,
			title: "Drift alert updated",
			message: alert.message,
			href: FIND_ROUTES.driftAlert({ id: alert._id.toString(), projectId: alert.projectId?.toString() }),
			severity: alert.severity,
			recipients: [],
			data: { alertId: alert._id.toString(), status: alert.status },
		});
	}
}
