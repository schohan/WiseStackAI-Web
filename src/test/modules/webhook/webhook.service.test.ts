import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { WebhookService } from "../../../lib/modules/webhook/webhook.service.js";

describe("WebhookService", () => {
	beforeAll(setupTestDb);
	afterAll(teardownTestDb);
	beforeEach(clearTestDb);

	it("keeps endpoints tenant-scoped and never returns secrets from list", async () => {
		const db = getTestDb();
		const orgId = new ObjectId();
		const otherOrgId = new ObjectId();
		const actorId = new ObjectId();
		const created = await new WebhookService(db, orgId).create({
			name: "Drift receiver",
			url: "https://example.com/hooks/drift",
			events: ["drift.alert.created"],
		}, actorId);
		await new WebhookService(db, otherOrgId).create({
			name: "Other org",
			url: "https://example.com/hooks/other",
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
});
