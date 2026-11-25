import { createHmac } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { runDueWebhookDeliveries, WebhookService } from "../../../lib/modules/webhook/webhook.service.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../../lib/modules/system-config/system-config.schema.js";

const { httpsRequest } = vi.hoisted(() => ({ httpsRequest: vi.fn() }));
vi.mock("node:https", async (importOriginal) => ({
	...await importOriginal<typeof import("node:https")>(),
	request: httpsRequest,
}));

function mockReceiver(status: number) {
	httpsRequest.mockImplementationOnce((_url, _options, callback) => {
		const request = new EventEmitter();
		return Object.assign(request, {
			setTimeout: vi.fn(),
			end: () => {
				const response = Object.assign(new EventEmitter(), { statusCode: status, headers: {}, resume: vi.fn() });
				callback(response);
				response.emit("end");
			},
		});
	});
}

describe("Integration Channels › outbound webhooks", () => {
	beforeAll(setupTestDb);
	afterAll(teardownTestDb);
	beforeEach(async () => {
		await clearTestDb();
		httpsRequest.mockReset();
	});

	it("keeps endpoints tenant-scoped and never returns secrets from list", async () => {
		const db = getTestDb();
		const orgId = new ObjectId();
		const otherOrgId = new ObjectId();
		const actorId = new ObjectId();
		const created = await new WebhookService(db, orgId).create({
			name: "Drift receiver",
			url: "https://1.1.1.1/hooks/drift",
			events: ["drift.alert.created"],
		}, actorId);
		await new WebhookService(db, otherOrgId).create({
			name: "Other org",
			url: "https://1.1.1.1/hooks/other",
			events: ["drift.alert.created"],
		}, actorId);

		const listed = await new WebhookService(db, orgId).list();
		expect(listed).toHaveLength(1);
		expect(listed[0]._id).toEqual(created._id);
		expect(listed[0]).not.toHaveProperty("secret");
	});

	it("rejects insecure non-local URLs", async () => {
		await expect(new WebhookService(getTestDb(), new ObjectId()).create({
			name: "Unsafe",
			url: "http://example.com/hook",
			events: ["drift.alert.created"],
		}, new ObjectId())).rejects.toThrow("HTTPS");
	});

	it("rejects HTTPS targets on private or reserved addresses", async () => {
		await expect(new WebhookService(getTestDb(), new ObjectId()).create({
			name: "Metadata service",
			url: "https://169.254.169.254/hook",
			events: ["drift.alert.created"],
		}, new ObjectId())).rejects.toThrow("private or reserved");
	});

	it("deduplicates events and retries a failed delivery with a valid signature", async () => {
		const db = getTestDb();
		const orgId = new ObjectId();
		await db.collection("organizations").insertOne({ _id: orgId, plan: "enterprise", featureFlags: {} });
		const service = new WebhookService(db, orgId);
		const endpoint = await service.create({
			name: "Receiver", url: "https://1.1.1.1/hooks", events: ["drift.alert.created"],
		}, new ObjectId());
		const data = { message: "Model changed" };
		await service.publish("drift.alert.created", data, { idempotencyKey: "alert-1" });
		await service.publish("drift.alert.created", data, { idempotencyKey: "alert-1" });
		const queued = (await service.get(endpoint._id))?.deliveries ?? [];
		expect(queued).toHaveLength(1);
		const [delivery] = queued;
		expect(JSON.parse(delivery.payload)).toMatchObject({ type: "drift.alert.created", data });

		mockReceiver(503);
		const now = delivery.nextRetryAt!;
		expect(await runDueWebhookDeliveries(db, { now })).toEqual({ delivered: 0, failed: 0 });
		const retry = (await service.get(endpoint._id))!.deliveries[0];
		expect(retry).toMatchObject({ attempt: 1, status: "pending", error: "HTTP 503" });
		const retryAt = retry.nextRetryAt!;
		await runDueWebhookDeliveries(db, { now: new Date(retryAt.getTime() - 1) });
		expect(httpsRequest).toHaveBeenCalledTimes(1);

		mockReceiver(204);
		expect(await runDueWebhookDeliveries(db, { now: retryAt })).toEqual({ delivered: 1, failed: 0 });
		const { headers } = httpsRequest.mock.calls[1][1];
		const signature = createHmac("sha256", endpoint.secret)
			.update(`${headers["x-wisestack-timestamp"]}.${delivery.payload}`).digest("hex");
		expect(headers).toMatchObject({ "x-wisestack-signature": `sha256=${signature}`, "x-wisestack-event": "drift.alert.created" });
		expect((await service.get(endpoint._id))?.deliveries[0]).toMatchObject({ attempt: 2, status: "delivered" });
	});

	it("queues Slack text payloads only while webhooks are enabled", async () => {
		const db = getTestDb();
		const orgId = new ObjectId();
		await db.collection("organizations").insertOne({ _id: orgId, plan: "enterprise", featureFlags: {} });
		const service = new WebhookService(db, orgId);
		const endpoint = await service.create({
			name: "Slack", url: "https://1.1.1.1/hooks", events: ["drift.alert.created"], kind: "slack_incoming",
		}, new ObjectId());
		await service.publish("drift.alert.created", { message: "Model changed" });
		const [delivery] = (await service.get(endpoint._id))!.deliveries;
		expect(JSON.parse(delivery.payload)).toMatchObject({
			text: "Model changed", event: { type: "drift.alert.created", data: { message: "Model changed" } },
		});

		await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
			scope: "org", scopeId: String(orgId), key: "enableWebhooks", value: false,
		});
		await service.publish("drift.alert.created", { message: "Disabled" });
		expect(await runDueWebhookDeliveries(db, { now: delivery.nextRetryAt! })).toEqual({ delivered: 0, failed: 1 });
		expect(httpsRequest).not.toHaveBeenCalled();
		expect((await service.get(endpoint._id))?.deliveries).toMatchObject([{ status: "failed" }]);
	});
});
