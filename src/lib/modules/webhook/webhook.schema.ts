import type { ObjectId } from "mongodb";

export const WEBHOOKS_COLLECTION = "webhooks";
export const WEBHOOK_DELIVERIES_COLLECTION = "webhookDeliveries";

export const WEBHOOK_EVENT_TYPES = [
	"drift.alert.created",
	"drift.alert.acknowledged",
	"drift.alert.dismissed",
	"drift.alert.challenger_added",
	"drift.alert.re_benchmark_started",
	"benchmark.queued",
	"benchmark.running",
	"benchmark.completed",
	"benchmark.failed",
	"benchmark.cancelled",
	"benchmark.gate_failed",
	"benchmark.decision.proposed",
	"benchmark.decision.approved",
	"benchmark.decision.rejected",
	"benchmark.decision.changes_requested",
	"benchmark.decision.withdrawn",
	"decision.comment.mentioned",
	"project.owner_changed",
	"credits.generation_budget_warning",
	"credits.auto_top_off_stopped",
	"credits.auto_top_off_added",
	"credits.low",
	"credits.limit",
	"credits.requested",
	"credits.request_decided",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export interface WebhookDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	name: string;
	url: string;
	secret: string;
	events: WebhookEventType[];
	active: boolean;
	kind: "generic" | "slack_incoming";
	createdBy: ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

export interface WebhookDeliveryDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	webhookId: ObjectId;
	eventId: string;
	/** Stable producer event identity; prevents duplicate outbox rows. */
	idempotencyKey?: string;
	eventType: WebhookEventType;
	attempt: number;
	status: "pending" | "delivered" | "failed";
	payload: string;
	responseStatus?: number;
	responseTimeMs?: number;
	error?: string;
	nextRetryAt?: Date;
	leaseId?: string;
	leaseExpiresAt?: Date;
	createdAt: Date;
	updatedAt: Date;
}
