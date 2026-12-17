import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../test/helpers/mongodb";
import { DRIFT_ALERTS_COLLECTION } from "../../features/drift/workflows/watch/drift.schema";
import { DRIFT_PROMPT_WATCHES_COLLECTION } from "../../features/drift/workflows/prompt-check/prompt-watch.schema";
import { migration046DriftPromptWatches } from "./046-drift-prompt-watches";

describe("migration 046", () => {
	let server: TestMongo;
	let client: MongoClient;
	let db: Db;

	beforeAll(async () => {
		server = await startTestMongo();
		client = new MongoClient(server.getUri());
		await client.connect();
		db = client.db(testDbName("drift-046"));
	}, 60_000);

	afterAll(async () => {
		await db?.dropDatabase();
		await client?.close();
		await server?.stop();
	});

	it("marks stored alerts as benchmark alerts and allows one watch per comparison", async () => {
		const orgId = new ObjectId();
		await db.collection(DRIFT_ALERTS_COLLECTION).insertMany([
			{ organizationId: orgId, type: "price_change" },
			{ organizationId: orgId, type: "output_changed", source: "comparison" },
		]);

		await migration046DriftPromptWatches.up(db);
		await migration046DriftPromptWatches.up(db);

		const sources = (await db.collection(DRIFT_ALERTS_COLLECTION).find({}).sort({ _id: 1 }).toArray()).map((alert) => alert.source);
		expect(sources).toEqual(["benchmark", "comparison"]);

		const watches = db.collection(DRIFT_PROMPT_WATCHES_COLLECTION);
		const quickCompareId = new ObjectId();
		await watches.insertOne({ organizationId: orgId, quickCompareId });
		await expect(watches.insertOne({ organizationId: orgId, quickCompareId })).rejects.toThrow(/duplicate key/);
	});
});
