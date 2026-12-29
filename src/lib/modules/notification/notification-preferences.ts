import type { Db, ObjectId } from "mongodb";
import { WEBHOOK_EVENT_TYPES, type WebhookEventType } from "../webhook/webhook.schema";

export const NOTIFICATION_PREFERENCES_COLLECTION = "notificationPreferences";

/** Events a person sees in the app, grouped for the settings page. Lifecycle-only events stay webhook-only. */
export const IN_APP_EVENT_TYPES = [
  { type: "benchmark.decision.proposed", label: "A model decision needs approval" },
  { type: "benchmark.decision.approved", label: "A decision you submitted or own is approved" },
  { type: "benchmark.decision.rejected", label: "A decision you submitted or own is rejected" },
  { type: "benchmark.decision.changes_requested", label: "An approver asks for changes to a decision you submitted or own" },
  { type: "benchmark.decision.withdrawn", label: "A decision awaiting your approval is withdrawn" },
  { type: "decision.comment.mentioned", label: "Someone mentions you in a decision comment" },
  { type: "drift.alert.created", label: "Drift detected on a project you own or watch" },
  { type: "benchmark.completed", label: "A benchmark you started finishes" },
  { type: "project.owner_changed", label: "A project is transferred to you" },
  { type: "credits.generation_budget_warning", label: "Dataset generation nears or reaches the monthly budget (org admins)" },
  { type: "credits.auto_top_off_stopped", label: "Auto top-off stops, because a payment failed or the monthly limit is reached (billing admins)" },
  { type: "credits.auto_top_off_added", label: "Auto top-off buys credits (billing admins)" },
  { type: "credits.low", label: "Credits are running low (billing admins)" },
  { type: "credits.limit", label: "You near or reach your monthly credit limit, or a project does (billing admins)" },
  { type: "credits.requested", label: "Someone asks for more credits (billing admins)" },
  { type: "credits.request_decided", label: "Your request for credits is answered" },
] as const satisfies ReadonlyArray<{ type: WebhookEventType; label: string }>;

/** Events that are also emailed to their recipients. Only what waits for someone to act, so inboxes stay quiet. */
export const EMAIL_EVENT_TYPES: readonly WebhookEventType[] = [
  "benchmark.decision.proposed",
  "benchmark.decision.approved",
  "benchmark.decision.rejected",
  "benchmark.decision.changes_requested",
  "decision.comment.mentioned",
  "credits.auto_top_off_stopped",
  "credits.low",
  "credits.requested",
  "credits.request_decided",
];

export interface NotificationPreferencesDocument {
  organizationId: ObjectId;
  userId: ObjectId;
  /** Event types this person doesn't want in the app. Mandatory deliveries ignore this. */
  mutedEventTypes: WebhookEventType[];
  /** Event types this person doesn't want by email. Mandatory deliveries ignore this. */
  mutedEmailEventTypes?: WebhookEventType[];
  updatedAt: Date;
}

export function parseMutedEventTypes(value: unknown): WebhookEventType[] | { error: string } {
  if (!Array.isArray(value)) return { error: "mutedEventTypes must be a list of event types" };
  const known = new Set<string>(WEBHOOK_EVENT_TYPES);
  const unknown = value.find((item) => typeof item !== "string" || !known.has(item));
  if (unknown !== undefined) return { error: `Unknown event type: ${String(unknown)}` };
  return [...new Set(value as WebhookEventType[])];
}

export type NotificationChannel = "inApp" | "email";

const FIELD: Record<NotificationChannel, "mutedEventTypes" | "mutedEmailEventTypes"> = {
  inApp: "mutedEventTypes",
  email: "mutedEmailEventTypes",
};

export async function getMutedEventTypes(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  channel: NotificationChannel = "inApp",
): Promise<WebhookEventType[]> {
  const doc = await db
    .collection<NotificationPreferencesDocument>(NOTIFICATION_PREFERENCES_COLLECTION)
    .findOne({ organizationId: orgId, userId });
  return doc?.[FIELD[channel]] ?? [];
}

export async function setMutedEventTypes(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  muted: WebhookEventType[],
  channel: NotificationChannel = "inApp",
): Promise<WebhookEventType[]> {
  await db
    .collection<NotificationPreferencesDocument>(NOTIFICATION_PREFERENCES_COLLECTION)
    .updateOne(
      { organizationId: orgId, userId },
      { $set: { [FIELD[channel]]: muted, updatedAt: new Date() } },
      { upsert: true },
    );
  return muted;
}

/** Recipients who haven't muted this event, plus mandatory ones regardless of their settings. */
export async function unmutedRecipients(
  db: Db,
  orgId: ObjectId,
  eventType: WebhookEventType,
  recipients: ObjectId[],
  mandatory: ObjectId[] = [],
  channel: NotificationChannel = "inApp",
): Promise<ObjectId[]> {
  if (recipients.length === 0) return [];
  const must = new Set(mandatory.map((id) => id.toString()));
  const muted = await db
    .collection<NotificationPreferencesDocument>(NOTIFICATION_PREFERENCES_COLLECTION)
    .find(
      { organizationId: orgId, userId: { $in: recipients }, [FIELD[channel]]: eventType },
      { projection: { userId: 1 } },
    )
    .toArray();
  const mutedIds = new Set(muted.map((doc) => doc.userId.toString()));
  return recipients.filter((id) => must.has(id.toString()) || !mutedIds.has(id.toString()));
}
