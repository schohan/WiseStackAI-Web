import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../test/helpers/mongodb.js";
import { getAppUserContext } from "./app-user-context";
import {
	getAccessibleTeams,
	isTeamContextExemptPath,
	resolveTeamContext,
	userCanAccessTeam,
	userHasOrgWideTeamAccess,
} from "./team-context";

let db: Db;

const orgId = new ObjectId();
const userId = new ObjectId();
const superadminUserId = new ObjectId();
const teamAId = new ObjectId();
const teamBId = new ObjectId();
const orgAdminRoleId = new ObjectId();
const superadminRoleId = new ObjectId();
const teamMemberRoleId = new ObjectId();

function requestWithCookie(cookie: string): Request {
	return new Request("http://localhost/app/projects", {
		headers: { cookie },
	});
}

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
		{ _id: teamMemberRoleId, name: "team_member" },
	]);
	await db.collection("teams").insertMany([
		{ _id: teamAId, organizationId: orgId, name: "General" },
		{ _id: teamBId, organizationId: orgId, name: "Engineering" },
	]);
});

describe("isTeamContextExemptPath", () => {
	it("exempts org admin routes", () => {
		expect(isTeamContextExemptPath("/app/settings")).toBe(true);
		expect(isTeamContextExemptPath("/app/settings/billing")).toBe(true);
		expect(isTeamContextExemptPath("/app/teams")).toBe(true);
		expect(isTeamContextExemptPath("/app/members")).toBe(true);
		expect(isTeamContextExemptPath("/app/admin/tenants")).toBe(true);
	});

	it("requires team context on workflow routes", () => {
		expect(isTeamContextExemptPath("/app/projects")).toBe(false);
		expect(isTeamContextExemptPath("/app/benchmarks")).toBe(false);
		expect(isTeamContextExemptPath("/app/projects/p1/datasets")).toBe(false);
	});
});

describe("getAccessibleTeams", () => {
	it("returns all org teams for org_admin without team membership", async () => {
		await db.collection("memberships").insertOne({
			userId,
			organizationId: orgId,
			teamId: null,
			roleId: orgAdminRoleId,
			status: "active",
		});

		const teams = await getAccessibleTeams(db, orgId, userId);

		expect(teams).toHaveLength(2);
		expect(teams.map((t) => t.name).sort()).toEqual(["Engineering", "General"]);
	});

	it("returns only member teams for non-admin users", async () => {
		await db.collection("memberships").insertOne({
			userId,
			organizationId: orgId,
			teamId: teamAId,
			roleId: teamMemberRoleId,
			status: "active",
		});

		const teams = await getAccessibleTeams(db, orgId, userId);

		expect(teams).toHaveLength(1);
		expect(teams[0].id).toBe(teamAId.toString());
		expect(teams[0].name).toBe("General");
	});

	it("returns all org teams for superadmin with matching assumed-org cookie", async () => {
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const request = requestWithCookie(`wisestack_assumed_org_id=${orgId.toString()}`);
		const teams = await getAccessibleTeams(db, orgId, superadminUserId, request);

		expect(teams).toHaveLength(2);
		expect(teams.map((t) => t.name).sort()).toEqual(["Engineering", "General"]);
	});

	it("does not grant org-wide access to superadmin without assumed-org cookie", async () => {
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const teams = await getAccessibleTeams(db, orgId, superadminUserId);

		expect(teams).toHaveLength(0);
	});

	it("does not grant org-wide access when assumed-org cookie targets a different org", async () => {
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const otherOrgId = new ObjectId();
		const request = requestWithCookie(`wisestack_assumed_org_id=${otherOrgId.toString()}`);
		const teams = await getAccessibleTeams(db, orgId, superadminUserId, request);

		expect(teams).toHaveLength(0);
	});
});

describe("userHasOrgWideTeamAccess", () => {
	it("returns true for superadmin assuming the current org", async () => {
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const request = requestWithCookie(`wisestack_assumed_org_id=${orgId.toString()}`);
		const allowed = await userHasOrgWideTeamAccess(db, orgId, superadminUserId, request);

		expect(allowed).toBe(true);
	});
});

describe("userCanAccessTeam", () => {
	it("allows superadmin to access any team in assumed org", async () => {
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const request = requestWithCookie(`wisestack_assumed_org_id=${orgId.toString()}`);
		const allowed = await userCanAccessTeam(db, orgId, superadminUserId, teamBId, request);

		expect(allowed).toBe(true);
	});
});

describe("resolveTeamContext", () => {
	it("auto-selects General team for superadmin assuming org", async () => {
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const request = requestWithCookie(`wisestack_assumed_org_id=${orgId.toString()}`);
		const ctx = await resolveTeamContext(db, orgId, superadminUserId, request);

		expect(ctx.needsTeamSelection).toBe(false);
		expect(ctx.activeTeamId).toBe(teamAId.toString());
		expect(ctx.activeTeamName).toBe("General");
		expect(ctx.accessibleTeams).toHaveLength(2);
	});
});

describe("getAppUserContext assumed org", () => {
	it("resolves team context for superadmin assuming an org", async () => {
		await db.collection("organizations").insertOne({
			_id: orgId,
			name: "Acme Corp",
			slug: "acme",
			status: "active",
		});
		await db.collection("memberships").insertOne({
			userId: superadminUserId,
			roleId: superadminRoleId,
		});

		const request = requestWithCookie(`wisestack_assumed_org_id=${orgId.toString()}`);
		const ctx = await getAppUserContext(
			db,
			{ user: { id: superadminUserId.toString() } },
			{ request },
		);

		expect(ctx.assumedOrg).toBe(true);
		expect(ctx.orgId).toBe(orgId.toString());
		expect(ctx.orgName).toBe("Acme Corp");
		expect(ctx.needsTeamSelection).toBe(false);
		expect(ctx.activeTeamId).toBe(teamAId.toString());
		expect(ctx.accessibleTeams).toHaveLength(2);
	});
});
