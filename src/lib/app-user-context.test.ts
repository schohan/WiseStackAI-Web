import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../test/helpers/mongodb.js";
import { getSettingsUserSummary } from "./app-user-context";

let db: Db;

const orgId = new ObjectId();
const userId = new ObjectId();
const orgAdminRoleId = new ObjectId();
const superadminRoleId = new ObjectId();

beforeAll(async () => {
	db = await setupTestDb();
});

afterAll(async () => {
	await teardownTestDb();
});

beforeEach(async () => {
	await clearTestDb();
	await db.collection("roles").insertMany([
		{ _id: orgAdminRoleId, name: "org_admin" },
		{ _id: superadminRoleId, name: "superadmin" },
	]);
	await db.collection("organizations").insertOne({
		_id: orgId,
		name: "Acme Corp",
	});
});

describe("getSettingsUserSummary", () => {
	it("skips system-level memberships without organizationId", async () => {
		await db.collection("memberships").insertMany([
			{
				userId,
				roleId: superadminRoleId,
				status: "active",
			},
			{
				userId,
				organizationId: orgId,
				teamId: null,
				roleId: orgAdminRoleId,
				status: "active",
			},
		]);

		const summary = await getSettingsUserSummary(db, {
			user: { id: userId.toString(), name: "Test User", email: "test@example.com" },
		});

		expect(summary.organizations).toHaveLength(1);
		expect(summary.organizations[0].orgName).toBe("Acme Corp");
		expect(summary.organizations[0].orgRole).toBe("org_admin");
	});
});
