import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpsRequest } from "node:https";
import { type Db, ObjectId } from "mongodb";
import { logger } from "../../shared/logger";
import { SystemConfigService } from "../system-config/system-config.service";
import {
	WEBHOOKS_COLLECTION,
	WEBHOOK_DELIVERIES_COLLECTION,
	type WebhookDeliveryDocument,
	type WebhookDocument,
	type WebhookEventType,
} from "./webhook.schema";

export class WebhookService {
	constructor(
		private db: Db,
		private orgId: ObjectId,
	) {}

	async list(): Promise<Array<Omit<WebhookDocument, "secret">>> {
		return this.db
			.collection<WebhookDocument>(WEBHOOKS_COLLECTION)
			.find({ organizationId: this.orgId })
			.project({ secret: 0 })
			.sort({ createdAt: -1 })
			.toArray() as Promise<Array<Omit<WebhookDocument, "secret">>>;
	}

	async get(id: ObjectId): Promise<{
		webhook: Omit<WebhookDocument, "secret">;
		deliveries: WebhookDeliveryDocument[];
	} | null> {
		const webhook = await this.db
			.collection<WebhookDocument>(WEBHOOKS_COLLECTION)
			.findOne({ _id: id, organizationId: this.orgId });
		if (!webhook) return null;
		const { secret: _secret, ...safe } = webhook;
		const deliveries = await this.db
			.collection<WebhookDeliveryDocument>(WEBHOOK_DELIVERIES_COLLECTION)
			.find({ organizationId: this.orgId, webhookId: id })
			.sort({ createdAt: -1 })
			.limit(50)
			.toArray();
		return { webhook: safe, deliveries };
	}

	async create(input: {
		name: string;
		url: string;
		events: WebhookEventType[];
		kind?: WebhookDocument["kind"];
	}, actorId: ObjectId): Promise<WebhookDocument> {
		await validateWebhookUrl(input.url);
		const now = new Date();
		const doc = {
			organizationId: this.orgId,
			name: input.name,
			url: input.url,
			events: input.events,
			kind: input.kind ?? "generic",
			active: true,
			secret: randomBytes(32).toString("hex"),
			createdBy: actorId,
			createdAt: now,
			updatedAt: now,
		};
		const result = await this.db.collection(WEBHOOKS_COLLECTION).insertOne(doc);
		return { _id: result.insertedId, ...doc };
	}

	async update(id: ObjectId, patch: {
		name?: string;
		url?: string;
		events?: WebhookEventType[];
		active?: boolean;
	}): Promise<WebhookDocument | null> {
		if (patch.url) await validateWebhookUrl(patch.url);
		return this.db.collection<WebhookDocument>(WEBHOOKS_COLLECTION).findOneAndUpdate(
			{ _id: id, organizationId: this.orgId },
			{ $set: { ...patch, updatedAt: new Date() } },
			{ returnDocument: "after" },
		);
	}

	async delete(id: ObjectId): Promise<boolean> {
		const result = await this.db.collection(WEBHOOKS_COLLECTION).deleteOne({
			_id: id,
			organizationId: this.orgId,
		});
		return result.deletedCount === 1;
	}

	async publish(
		eventType: WebhookEventType,
		data: Record<string, unknown>,
		options: { idempotencyKey?: string } = {},
	): Promise<void> {
		if (!(await webhooksEnabled(this.db, this.orgId))) {
			return;
		}
		const endpoints = await this.db
			.collection<WebhookDocument>(WEBHOOKS_COLLECTION)
			.find({ organizationId: this.orgId, active: true, events: eventType })
			.toArray();
		await Promise.all(endpoints.map((endpoint) => this.enqueue(endpoint, eventType, data, options.idempotencyKey)));
	}

	async test(id: ObjectId): Promise<void> {
		const endpoint = await this.db.collection<WebhookDocument>(WEBHOOKS_COLLECTION)
			.findOne({ _id: id, organizationId: this.orgId });
		if (!endpoint) throw new Error("Webhook not found");
		await this.enqueue(endpoint, endpoint.events[0] ?? "drift.alert.created", { test: true });
	}

	private async enqueue(
		endpoint: WebhookDocument,
		eventType: WebhookEventType,
		data: Record<string, unknown>,
		idempotencyKey?: string,
	): Promise<void> {
		const eventId = randomUUID();
		const payload = endpoint.kind === "slack_incoming"
			? JSON.stringify({ text: String(data.message ?? eventType), event: { id: eventId, type: eventType, data } })
			: JSON.stringify({ id: eventId, type: eventType, createdAt: new Date().toISOString(), data });
		const now = new Date();
		const delivery = {
			organizationId: this.orgId,
			webhookId: endpoint._id,
			eventId,
			eventType,
			...(idempotencyKey ? { idempotencyKey } : {}),
			payload,
			attempt: 0,
			status: "pending",
			nextRetryAt: now,
			createdAt: now,
			updatedAt: now,
		} as WebhookDeliveryDocument;
		if (!idempotencyKey) {
			await this.db.collection<WebhookDeliveryDocument>(WEBHOOK_DELIVERIES_COLLECTION).insertOne(delivery);
			return;
		}
		await this.db.collection<WebhookDeliveryDocument>(WEBHOOK_DELIVERIES_COLLECTION).updateOne(
			{ organizationId: this.orgId, webhookId: endpoint._id, idempotencyKey },
			{ $setOnInsert: delivery },
			{ upsert: true },
		);
	}
}

export async function runDueWebhookDeliveries(
	db: Db,
	options: { now?: Date; limit?: number; leaseMs?: number } = {},
): Promise<{ delivered: number; failed: number }> {
	const now = options.now ?? new Date();
	const leaseMs = options.leaseMs ?? 30_000;
	let delivered = 0;
	let failed = 0;
	for (let count = 0; count < (options.limit ?? 100); count += 1) {
		const leaseId = randomUUID();
		const delivery = await db.collection<WebhookDeliveryDocument>(WEBHOOK_DELIVERIES_COLLECTION)
			.findOneAndUpdate(
				{
					status: "pending",
					nextRetryAt: { $lte: now },
					$or: [{ leaseExpiresAt: { $exists: false } }, { leaseExpiresAt: { $lte: now } }],
				},
				{ $set: { leaseId, leaseExpiresAt: new Date(now.getTime() + leaseMs), updatedAt: now } },
				{ sort: { nextRetryAt: 1 }, returnDocument: "after" },
			);
		if (!delivery) break;
		const endpoint = await db.collection<WebhookDocument>(WEBHOOKS_COLLECTION).findOne({
			_id: delivery.webhookId,
			organizationId: delivery.organizationId,
			active: true,
		});
		if (!endpoint || !(await webhooksEnabled(db, delivery.organizationId))) {
			await finishDelivery(db, delivery, leaseId, { status: "failed", error: "Webhook is inactive or disabled" });
			failed += 1;
			continue;
		}
		const started = Date.now();
		const log = logger.child({
			orgId: delivery.organizationId.toString(),
			webhookId: endpoint._id.toString(),
			eventId: delivery.eventId,
			eventType: delivery.eventType,
			attempt: delivery.attempt + 1,
		});
		try {
			const timestamp = Math.floor(Date.now() / 1000).toString();
			const signature = createHmac("sha256", endpoint.secret)
				.update(`${timestamp}.${delivery.payload}`)
				.digest("hex");
			const response = await safeWebhookFetch(endpoint.url, {
				"content-type": "application/json",
				"x-wisestack-event": delivery.eventType,
				"x-wisestack-timestamp": timestamp,
				"x-wisestack-signature": `sha256=${signature}`,
			}, delivery.payload);
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			await finishDelivery(db, delivery, leaseId, {
				status: "delivered",
				responseStatus: response.status,
				responseTimeMs: Date.now() - started,
			});
			delivered += 1;
			log.info({ status: response.status, durationMs: Date.now() - started }, "webhook delivered");
		} catch (error) {
			const attempt = delivery.attempt + 1;
			const terminal = attempt >= 5;
			await finishDelivery(db, delivery, leaseId, {
				status: terminal ? "failed" : "pending",
				error: error instanceof Error ? error.message : "Delivery failed",
				responseTimeMs: Date.now() - started,
				nextRetryAt: terminal ? undefined : new Date(now.getTime() + Math.min(60 * 60_000, 1_000 * 2 ** attempt)),
			});
			failed += terminal ? 1 : 0;
			const fields = { err: error, durationMs: Date.now() - started };
			if (terminal) log.error(fields, "webhook delivery failed for good");
			else log.warn(fields, "webhook delivery will retry");
		}
	}
	return { delivered, failed };
}

async function webhooksEnabled(db: Db, orgId: ObjectId): Promise<boolean> {
	try {
		return await new SystemConfigService(db).isFeatureEnabled(orgId, "enableWebhooks");
	} catch {
		return false;
	}
}

async function finishDelivery(
	db: Db,
	delivery: WebhookDeliveryDocument,
	leaseId: string,
	patch: Partial<WebhookDeliveryDocument>,
): Promise<void> {
	const unset: Record<string, ""> = { leaseId: "", leaseExpiresAt: "" };
	if (patch.nextRetryAt === undefined && patch.status !== "pending") unset.nextRetryAt = "";
	await db.collection<WebhookDeliveryDocument>(WEBHOOK_DELIVERIES_COLLECTION).updateOne(
		{ _id: delivery._id, leaseId },
		{
			$set: { ...patch, attempt: delivery.attempt + 1, updatedAt: new Date() },
			$unset: unset,
		},
	);
}

async function safeWebhookFetch(
	initialUrl: string,
	headers: Record<string, string>,
	body: string,
): Promise<Response> {
	let current = initialUrl;
	for (let redirects = 0; redirects <= 3; redirects += 1) {
		const target = await resolveWebhookTarget(current);
		const response = await pinnedPost(target.url, target.address, headers, body);
		if (![301, 302, 303, 307, 308].includes(response.status)) return response;
		const location = response.headers.get("location");
		if (!location) throw new Error("Webhook redirect is missing Location");
		if (redirects === 3) throw new Error("Webhook redirected too many times");
		current = new URL(location, current).toString();
	}
	throw new Error("Webhook redirected too many times");
}

export async function validateWebhookUrl(value: string): Promise<void> {
	await resolveWebhookTarget(value);
}

async function resolveWebhookTarget(value: string): Promise<{ url: URL; address: string }> {
	const url = new URL(value);
	if (url.protocol !== "https:") throw new Error("Webhook URL must use HTTPS");
	if (url.username || url.password) throw new Error("Webhook URL cannot include credentials");
	if (url.port && url.port !== "443") throw new Error("Webhook URL must use the standard HTTPS port");
	const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
	if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
		throw new Error("Webhook URL cannot target a local host");
	}
	const addresses = isIP(hostname)
		? [{ address: hostname }]
		: await lookup(hostname, { all: true, verbatim: true });
	if (!addresses.length || addresses.some(({ address }) => isReservedAddress(address))) {
		throw new Error("Webhook URL resolves to a private or reserved address");
	}
	return { url, address: addresses[0].address };
}

function pinnedPost(
	url: URL,
	address: string,
	headers: Record<string, string>,
	body: string,
): Promise<Response> {
	return new Promise((resolve, reject) => {
		const request = httpsRequest(url, {
			method: "POST",
			headers,
			servername: url.hostname,
			lookup: (_hostname, _options, callback) => callback(
				null,
				address,
				isIP(address) as 4 | 6,
			),
		}, (response) => {
			response.resume();
			response.once("end", () => resolve(new Response(null, {
				status: response.statusCode ?? 500,
				headers: response.headers as Record<string, string>,
			})));
		});
		request.setTimeout(10_000, () => request.destroy(new Error("Webhook delivery timed out")));
		request.once("error", reject);
		request.end(body);
	});
}

function isReservedAddress(address: string): boolean {
	const normalized = address.toLowerCase().split("%")[0];
	if (normalized.startsWith("::ffff:")) return isReservedAddress(normalized.slice(7));
	if (isIP(normalized) === 4) {
		const [a, b] = normalized.split(".").map(Number);
		return a === 0 || a === 10 || a === 127 || a >= 224 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && (b === 0 || b === 168)) ||
			(a === 198 && (b === 18 || b === 19)) ||
			(a === 198 && b === 51) || (a === 203 && b === 0);
	}
	return normalized === "::" || normalized === "::1" ||
		normalized.startsWith("fc") || normalized.startsWith("fd") ||
		normalized.startsWith("ff") || /^fe[89ab]/.test(normalized) ||
		normalized.startsWith("100:") || normalized.startsWith("64:ff9b:1:") ||
		normalized.startsWith("2001:2:") || normalized.startsWith("2001:10:") ||
		normalized.startsWith("2001:db8:");
}
