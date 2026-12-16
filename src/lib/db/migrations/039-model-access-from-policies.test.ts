import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../test/helpers/mongodb";
import { creatorListFromPolicies, migration039ModelAccessFromPolicies } from "./039-model-access-from-policies";

const same = (value: string) => value;

describe("creatorListFromPolicies", () => {
	it("unions denies, intersects allow lists, and drops denied ids from them", () => {
		expect(creatorListFromPolicies([{ deniedProviders: ["deepseek"] }, { deniedProviders: ["x-ai"] }], same)).toEqual({
			mode: "deny",
			ids: ["deepseek", "x-ai"],
		});
		expect(
			creatorListFromPolicies(
				[{ allowedProviders: ["openai", "anthropic", "google"] }, { allowedProviders: ["anthropic", "openai"], deniedProviders: ["openai"] }],
				same,
			),
		).toEqual({ mode: "allow", ids: ["anthropic"] });
		expect(creatorListFromPolicies([{ allowedProviders: ["openai"] }, { allowedProviders: ["anthropic"] }], same)).toBeNull();
	});
});

describe("migration 039", () => {
	let server: TestMongo;
	let client: MongoClient;
	let db: Db;

	beforeAll(async () => {
		server = await startTestMongo();
		client = new MongoClient(server.getUri());
		await client.connect();
		db = client.db(testDbName("model-access-migration"));
	}, 60_000);

	afterAll(async () => {
		await client?.close();
		await server?.stop();
	});

	it("moves applied provider lists to the org's creator list and removes them from policies", async () => {
		const enterprise = new ObjectId();
		const free = new ObjectId();
		const alreadySet = new ObjectId();
		await db.collection("organizations").insertMany([
			{ _id: enterprise, name: "E", plan: "enterprise", settings: {}, featureFlags: { enableCompliancePolicies: true } },
			{ _id: free, name: "F", plan: "free", settings: {}, featureFlags: {} },
			{
				_id: alreadySet,
				name: "S",
				plan: "enterprise",
				settings: { modelAccess: { creators: { mode: "deny", ids: ["meta-llama"] }, hosts: { mode: "deny", ids: [] } } },
				featureFlags: { enableCompliancePolicies: true },
			},
		]);
		// Policies are on for every plan now; this org had them switched off, so its lists never applied.
		await db.collection("systemConfig").insertOne({
			key: "enableCompliancePolicies", value: false, valueType: "boolean", scope: "org", scopeId: free.toString(),
		});
		await db.collection("providers").insertOne({ _id: new ObjectId(), slug: "deep-seek", name: "DeepSeek", sourceKeys: { openrouter: "deepseek" } });
		const policy = (organizationId: ObjectId, status: string, deniedProviders: string[]) => ({
			_id: new ObjectId(),
			organizationId,
			name: "Policy",
			status,
			frameworks: [],
			allowedRegions: [],
			deniedRegions: [],
			allowedProviders: [],
			deniedProviders,
		});
		await db.collection("compliancePolicies").insertMany([
			policy(enterprise, "active", ["deepseek", "x-ai"]),
			policy(enterprise, "inactive", ["openai"]),
			policy(free, "active", ["deepseek"]),
			policy(alreadySet, "active", ["deepseek"]),
		]);

		await migration039ModelAccessFromPolicies.up(db);
		await migration039ModelAccessFromPolicies.up(db); // safe to run twice

		const settings = async (id: ObjectId) => (await db.collection("organizations").findOne({ _id: id }))?.settings;
		expect((await settings(enterprise))?.modelAccess?.creators).toEqual({ mode: "deny", ids: ["deepseek", "x-ai"] });
		expect((await settings(free))?.modelAccess).toBeUndefined();
		expect((await settings(alreadySet))?.modelAccess?.creators.ids).toEqual(["meta-llama"]);
		const leftover = await db
			.collection("compliancePolicies")
			.countDocuments({ $or: [{ allowedProviders: { $exists: true } }, { deniedProviders: { $exists: true } }] });
		expect(leftover).toBe(0);
	});
});
