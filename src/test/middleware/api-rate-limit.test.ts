import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb } from "../helpers/mongodb.js";
import { API_KEYS_COLLECTION } from "../../lib/modules/api-key/api-key.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../lib/modules/organization/organization.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../lib/modules/system-config/system-config.schema.js";
import { withRequestContext, getApiRateLimitState } from "../../lib/request-context.js";
import {
	API_RATE_LIMITS_COLLECTION,
	apiRateLimitFor,
	clearApiRateLimitCache,
	countApiRequest,
	rateLimitHeaders,
} from "../../lib/modules/api-key/api-rate-limit.js";
import { migration047ApiRateLimits } from "../../lib/db/migrations/047-api-rate-limits.js";

const mockGetSession = vi.fn();
vi.mock("../../lib/auth", () => ({
	getAuth: () => ({ api: { getSession: mockGetSession } }),
}));

let db: Db;
vi.mock("../../lib/db-config", () => ({
	getMongoDb: () => db,
}));

import { requireAuth } from "../../lib/middleware/auth.js";

const userId = new ObjectId();
const orgA = new ObjectId();
const orgB = new ObjectId();
const rawA = `wsk_${"a".repeat(32)}`;
const rawB = `wsk_${"b".repeat(32)}`;

async function insertKey(raw: string, orgId: ObjectId) {
	await db.collection(API_KEYS_COLLECTION).insertOne({
		_id: new ObjectId(),
		organizationId: orgId,
		prefix: raw.slice(0, 8),
		hashedKey: createHash("sha256").update(raw).digest("hex"),
		label: "test",
		scope: "organization",
		permissions: ["quickCompare.read"],
		createdBy: userId,
		status: "active",
		createdAt: new Date(),
	});
}

async function seedOrg(id: ObjectId) {
	await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
		_id: id,
		name: "Org",
		slug: id.toString(),
		ownerId: userId,
		plan: "starter",
		settings: {},
		status: "active",
		createdAt: new Date(),
		updatedAt: new Date(),
	});
}

async function setOrgLimit(orgId: ObjectId, value: number) {
	await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
		key: "apiRateLimitPerMinute",
		scope: "org",
		scopeId: orgId.toString(),
		value,
		valueType: "number",
		createdAt: new Date(),
		updatedAt: new Date(),
	});
}

/** One request, as the app handles it: middleware guards and the route each authenticate. */
function request(raw: string, authCalls = 1) {
	return withRequestContext(async () => {
		const req = new Request("http://localhost/api/test", { headers: { authorization: `Bearer ${raw}` } });
		let result: Awaited<ReturnType<typeof requireAuth>> | undefined;
		for (let i = 0; i < authCalls; i += 1) result = await requireAuth(req);
		return { result: result!, state: getApiRateLimitState() };
	});
}

beforeAll(async () => {
	db = await setupTestDb();
	await migration047ApiRateLimits.up(db);
});

afterAll(async () => {
	await teardownTestDb();
});

beforeEach(async () => {
	clearApiRateLimitCache();
	mockGetSession.mockReset();
	mockGetSession.mockResolvedValue(null);
	for (const name of [ORGANIZATIONS_COLLECTION, API_KEYS_COLLECTION, SYSTEM_CONFIG_COLLECTION, API_RATE_LIMITS_COLLECTION]) {
		await db.collection(name).deleteMany({});
	}
	await seedOrg(orgA);
	await seedOrg(orgB);
	await insertKey(rawA, orgA);
	await insertKey(rawB, orgB);
});

describe("countApiRequest", () => {
	it("counts per org per minute and starts again in the next minute", async () => {
		const minute = Date.UTC(2026, 11, 17, 12, 0, 0);
		const first = await countApiRequest(db, orgA, 2, minute + 1_000);
		const second = await countApiRequest(db, orgA, 2, minute + 30_000);
		const third = await countApiRequest(db, orgA, 2, minute + 59_000);
		expect([first.remaining, second.remaining, third.remaining]).toEqual([1, 0, 0]);
		expect([first.limited, second.limited, third.limited]).toEqual([false, false, true]);
		expect(third.resetAt.getTime()).toBe(minute + 60_000);

		expect((await countApiRequest(db, orgB, 2, minute + 59_000)).limited).toBe(false);
		expect((await countApiRequest(db, orgA, 2, minute + 60_000)).remaining).toBe(1);
	});

	it("counts every one of many requests made at once", async () => {
		const now = Date.UTC(2026, 11, 17, 12, 5, 0);
		const states = await Promise.all(Array.from({ length: 25 }, () => countApiRequest(db, orgA, 100, now)));
		expect(Math.min(...states.map((state) => state.remaining))).toBe(75);
		const doc = await db.collection(API_RATE_LIMITS_COLLECTION).findOne({});
		expect(doc).toMatchObject({ count: 25 });
		expect(doc?.expiresAt).toEqual(new Date(now + 120_000));
	});

	it("is removed by a TTL index", async () => {
		const indexes = await db.collection(API_RATE_LIMITS_COLLECTION).indexes();
		expect(indexes.find((index) => index.name === "expiresAt_ttl")).toMatchObject({ expireAfterSeconds: 0 });
	});
});

describe("apiRateLimitFor", () => {
	it("uses the org override, else the platform default of 60, and caches it for 30 s", async () => {
		expect(await apiRateLimitFor(db, orgA, 0)).toBe(60);
		await setOrgLimit(orgA, 5);
		expect(await apiRateLimitFor(db, orgA, 10_000)).toBe(60);
		expect(await apiRateLimitFor(db, orgA, 31_000)).toBe(5);
	});
});

describe("requireAuth with an API key", () => {
	it("counts a request once however often it authenticates, and answers 429 over the limit", async () => {
		await setOrgLimit(orgA, 2);
		const first = await request(rawA, 3);
		const second = await request(rawA, 3);
		expect(first.result).not.toBeInstanceOf(Response);
		expect(second.result).not.toBeInstanceOf(Response);
		expect(second.state).toMatchObject({ limit: 2, remaining: 0, limited: false });

		const third = await request(rawA, 3);
		expect(third.result).toBeInstanceOf(Response);
		const response = third.result as Response;
		expect(response.status).toBe(429);
		expect(await response.json()).toMatchObject({ code: "RATE_LIMITED" });
		expect(response.headers.get("X-RateLimit-Limit")).toBe("2");
		expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
		expect(Number(response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

		// Another org's keys have their own count.
		expect((await request(rawB)).result).not.toBeInstanceOf(Response);
	});

	it("doesn't count signed-in browser sessions", async () => {
		await setOrgLimit(orgA, 1);
		mockGetSession.mockResolvedValue({ user: { id: userId.toString(), email: "user@example.com" }, session: { id: "s1" } });
		for (let i = 0; i < 3; i += 1) {
			const { result, state } = await request(rawA);
			expect(result).not.toBeInstanceOf(Response);
			expect(state).toBeUndefined();
		}
		expect(await db.collection(API_RATE_LIMITS_COLLECTION).countDocuments()).toBe(0);
	});

	it("lets requests through when the count can't be read", async () => {
		await setOrgLimit(orgA, 1);
		const collection = db.collection.bind(db);
		const spy = vi.spyOn(db, "collection").mockImplementation(((name: string) => {
			if (name === API_RATE_LIMITS_COLLECTION) throw new Error("counter down");
			return collection(name);
		}) as typeof db.collection);
		try {
			const { result, state } = await request(rawA);
			expect(result).not.toBeInstanceOf(Response);
			expect(state).toBeNull();
		} finally {
			spy.mockRestore();
		}
	});
});

describe("rateLimitHeaders", () => {
	it("adds Retry-After only when limited", () => {
		const resetAt = new Date(60_000);
		expect(rateLimitHeaders({ limit: 5, remaining: 3, resetAt, limited: false }, 0)).toEqual({
			"X-RateLimit-Limit": "5",
			"X-RateLimit-Remaining": "3",
			"X-RateLimit-Reset": "60",
		});
		expect(rateLimitHeaders({ limit: 5, remaining: 0, resetAt, limited: true }, 15_500)["Retry-After"]).toBe("45");
	});
});
