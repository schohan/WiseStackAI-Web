import { type Db, ObjectId } from "mongodb";
import { WebhookService } from "../webhook/webhook.service";
import type { WebhookEventType } from "../webhook/webhook.schema";
import { EMAIL_EVENT_TYPES, unmutedRecipients } from "./notification-preferences";
import { sendEmail } from "../../shared/email/send-email";
import { renderEmail } from "../../shared/email/layout";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { authPublicBaseURL, auth } from "../../config";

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

	/**
	 * Sends an event in-app to the named recipients and to subscribed webhooks. Recipients who
	 * muted the event type are skipped unless they are also listed as mandatory. An empty
	 * recipient list sends the event to webhooks only.
	 */
	async publish(input: {
		eventType: WebhookEventType;
		title: string;
		message: string;
		href: string;
		severity: NotificationDocument["severity"];
		data: Record<string, unknown>;
		recipients: ObjectId[];
		/** Recipients who can't mute this delivery, e.g. an approver asked to review. */
		mandatoryRecipients?: ObjectId[];
		webhookIdempotencyKey?: string;
	}): Promise<void> {
		const unique = [...new Map(input.recipients.map((id) => [id.toString(), id])).values()];
		const userIds = await unmutedRecipients(this.db, this.orgId, input.eventType, unique, input.mandatoryRecipients);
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
		if (EMAIL_EVENT_TYPES.includes(input.eventType)) {
			const emailIds = await unmutedRecipients(this.db, this.orgId, input.eventType, unique, input.mandatoryRecipients, "email");
			await this.email(emailIds, input);
		}
		await new WebhookService(this.db, this.orgId).publish(input.eventType, {
			title: input.title,
			message: input.message,
			href: input.href,
			severity: input.severity,
			...input.data,
		}, { idempotencyKey: input.webhookIdempotencyKey });
	}

	/**
	 * Emails the title, message and a link. Bodies never carry dataset content; the message is
	 * the same short sentence shown in the app. Failures are logged and never block the event.
	 */
	private async email(
		userIds: ObjectId[],
		input: { title: string; message: string; href: string },
	): Promise<void> {
		if (userIds.length === 0) return;
		const users = await this.db
			.collection<{ _id: ObjectId; email?: string }>(AUTH_COLLECTIONS.users)
			.find({ _id: { $in: userIds } }, { projection: { email: 1 } })
			.toArray();
		const base = (authPublicBaseURL ?? auth.baseURL).replace(/\/$/, "");
		const link = input.href.startsWith("http") ? input.href : `${base}${input.href}`;
		await Promise.allSettled(
			users
				.filter((user) => typeof user.email === "string" && user.email.includes("@"))
				.map((user) =>
					sendEmail({
						to: user.email!,
						subject: input.title,
						...renderEmail({
							preheader: input.message,
							heading: input.title,
							paragraphs: [input.message],
							action: { label: "View in WiseStack AI", url: link },
							footer: `This notification was sent to ${user.email}. To choose which updates you receive by email, go to Settings in WiseStack AI.`,
						}),
						label: "notification",
						consoleDetails: { link },
					}),
				),
		);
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

	async unreadCount(userId: ObjectId): Promise<number> {
		return this.db.collection(NOTIFICATIONS_COLLECTION).countDocuments({
			organizationId: this.orgId,
			userId,
			readAt: { $exists: false },
		});
	}

	async markAllRead(userId: ObjectId): Promise<number> {
		const result = await this.db.collection(NOTIFICATIONS_COLLECTION).updateMany(
			{ organizationId: this.orgId, userId, readAt: { $exists: false } },
			{ $set: { readAt: new Date() } },
		);
		return result.modifiedCount;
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
