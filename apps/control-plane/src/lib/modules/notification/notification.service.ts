import { type Db, ObjectId } from "mongodb";
import { WebhookService } from "../webhook/webhook.service";
import type { WebhookEventType } from "../webhook/webhook.schema";
import { MEMBERSHIPS_COLLECTION, type MembershipDocument } from "../membership/membership.schema";

export const NOTIFICATIONS_COLLECTION = "notifications";

export interface NotificationDocument {
	_id: ObjectId;
	organizationId: ObjectId;
	userId?: ObjectId;
	eventType: WebhookEventType;
	title: string;
	message: string;
	href: string;
	severity: "info" | "warning" | "critical";
	readAt?: Date;
	createdAt: Date;
}

export class NotificationService {
	constructor(
		private db: Db,
		private orgId: ObjectId,
	) {}

	async publish(input: {
		eventType: WebhookEventType;
		title: string;
		message: string;
		href: string;
		severity: NotificationDocument["severity"];
		data: Record<string, unknown>;
		inApp?: boolean;
		webhookIdempotencyKey?: string;
	}): Promise<void> {
		if (input.inApp !== false) {
			const memberships = await this.db.collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
				.find({ organizationId: this.orgId, status: { $nin: ["deactivated", "deleted"] } })
				.project({ userId: 1 })
				.toArray();
			const userIds = [...new Map(memberships.map(({ userId }) => [userId.toString(), userId])).values()];
			if (userIds.length) {
				const createdAt = new Date();
				await this.db.collection(NOTIFICATIONS_COLLECTION).insertMany(userIds.map((userId) => ({
					organizationId: this.orgId,
					userId,
					eventType: input.eventType,
					title: input.title,
					message: input.message,
					href: input.href,
					severity: input.severity,
					createdAt,
				})));
			}
		}
		await new WebhookService(this.db, this.orgId).publish(input.eventType, {
			title: input.title,
			message: input.message,
			href: input.href,
			severity: input.severity,
			...input.data,
		}, { idempotencyKey: input.webhookIdempotencyKey });
	}

	async list(userId: ObjectId, limit = 50): Promise<NotificationDocument[]> {
		return this.db.collection<NotificationDocument>(NOTIFICATIONS_COLLECTION)
			.find({
				organizationId: this.orgId,
				userId,
			})
			.sort({ createdAt: -1 })
			.limit(Math.min(limit, 100))
			.toArray();
	}

	async markRead(id: ObjectId, userId: ObjectId): Promise<boolean> {
		const result = await this.db.collection(NOTIFICATIONS_COLLECTION).updateOne(
			{
				_id: id,
				organizationId: this.orgId,
				userId,
			},
			{ $set: { readAt: new Date() } },
		);
		return result.matchedCount === 1;
	}
}
