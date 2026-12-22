import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, MongoClient } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../test/helpers/mongodb";
import { migration049UnknownCosts } from "./049-unknown-costs";

describe("migration 049", () => {
	let server: TestMongo;
	let client: MongoClient;
	let db: Db;

	beforeAll(async () => {
		server = await startTestMongo();
		client = new MongoClient(server.getUri());
		await client.connect();
		db = client.db(testDbName("costs-049"));
	}, 60_000);

	afterAll(async () => {
		await db?.dropDatabase();
		await client?.close();
		await server?.stop();
	});

	const all = (name: string) => db.collection(name).find({}, { projection: { _id: 0 } }).sort({ _id: 1 }).toArray();

	it("clears figures worked out from a router's price and leaves the rest", async () => {
		const pick = (tier: string, cost: number) => ({ tier, modelId: "m", observedTestRunCostUsd: cost, observedTestRunEconomics: { observedTestRunCostUsd: cost } });
		await db.collection("benchmarkResults").insertMany([{ metadata: { cost: -36 } }, { metadata: { cost: 0 } }, { metadata: { cost: 0.2 } }]);
		await db.collection("benchmarks").insertMany([
			{ recommendations: { recommendations: [pick("performance", -36), pick("budget", -36), pick("balanced", 0.2)] } },
			{ approvedModel: { tier: "budget" }, recommendations: { recommendations: [pick("budget", -36), pick("balanced", -36)] } },
		]);
		await db.collection("driftAlerts").insertMany([
			{ type: "new_model", status: "new", newModels: [{ price: -2000 }] },
			{ type: "new_model", status: "new", newModels: [{ price: -2000 }, { price: 0.1 }] },
			{ type: "new_model", status: "new", newModels: [{ price: 0.1 }] },
			{ type: "pricing", status: "new" },
		]);
		await db.collection("driftPromptWatches").insertMany([
			{ newModels: { found: [{ price: -2000, chosenPrice: 0.1 }, { price: 0.1, chosenPrice: 0.2 }] } },
			{ newModels: { found: [{ price: 0.1, chosenPrice: -2000 }] } },
		]);
		await db.collection("creditUsageRecords").insertOne({
			models: [
				{ displayName: "Router", credits: -2, input1kTokens: -1000, output1kTokens: -1000 },
				{ displayName: "Priced", credits: -2, input1kTokens: 0.1, output1kTokens: 0.2 },
			],
		});

		await migration049UnknownCosts.up(db);
		await migration049UnknownCosts.up(db);

		expect((await all("benchmarkResults")).map((row) => row.metadata.cost)).toEqual([null, 0, 0.2]);
		expect((await all("benchmarks")).map((row) => row.recommendations.recommendations)).toEqual([
			[{ tier: "performance", modelId: "m" }, pick("balanced", 0.2)],
			[{ tier: "budget", modelId: "m" }],
		]);
		expect((await all("driftAlerts")).map((row) => [row.status, row.newModels?.map((model: { price: number }) => model.price)])).toEqual([
			["dismissed", [null]],
			["new", [null, 0.1]],
			["new", [0.1]],
			["new", undefined],
		]);
		expect((await all("driftPromptWatches")).map((row) => row.newModels.found)).toEqual([
			[{ price: 0.1, chosenPrice: 0.2 }],
			[{ price: 0.1, chosenPrice: null }],
		]);
		expect((await all("creditUsageRecords"))[0]?.models).toEqual([
			{ displayName: "Router", credits: -2 },
			{ displayName: "Priced", credits: -2, input1kTokens: 0.1, output1kTokens: 0.2 },
		]);
	});
});
