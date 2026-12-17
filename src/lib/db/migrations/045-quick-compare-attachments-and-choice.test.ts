import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../test/helpers/mongodb";
import { QUICK_COMPARES_COLLECTION } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema";
import { legacyChoiceName, migration045QuickCompareAttachmentsAndChoice } from "./045-quick-compare-attachments-and-choice";

describe("legacyChoiceName", () => {
	it("uses the comparison name, else a prompt excerpt", () => {
		expect(legacyChoiceName({ name: " Support replies ", prompt: "x" })).toBe("Support replies");
		expect(legacyChoiceName({ prompt: "Write a short\n apology email" })).toBe("Write a short apology email");
		expect(legacyChoiceName({ prompt: "a".repeat(100) })).toHaveLength(80);
		expect(legacyChoiceName({})).toBe("Model choice");
	});
});

describe("migration 045", () => {
	let server: TestMongo;
	let client: MongoClient;
	let db: Db;

	beforeAll(async () => {
		server = await startTestMongo();
		client = new MongoClient(server.getUri());
		await client.connect();
		db = client.db(testDbName("quick-compare-045"));
	}, 60_000);

	afterAll(async () => {
		await client?.close();
		await server?.stop();
	});

	it("turns single attachments into lists and names older winners", async () => {
		const file = { fileId: "f1", name: "a.png", mimeType: "image/png" };
		const createdBy = new ObjectId();
		const updatedAt = new Date("2026-11-01T00:00:00Z");
		const [withFile, withWinner, chosen, plain] = [new ObjectId(), new ObjectId(), new ObjectId(), new ObjectId()];
		await db.collection(QUICK_COMPARES_COLLECTION).insertMany([
			{ _id: withFile, prompt: "p", attachment: file, runs: [{ id: "r1", attachment: file }, { id: "r2" }] },
			{ _id: withWinner, prompt: "Summarise tickets", winnerInferenceId: "acme/alpha", createdBy, updatedAt },
			{ _id: chosen, prompt: "p", winnerInferenceId: "acme/alpha", choice: { name: "Kept", chosenAt: updatedAt } },
			{ _id: plain, prompt: "p" },
		]);

		await migration045QuickCompareAttachmentsAndChoice.up(db);
		// Running again changes nothing.
		await migration045QuickCompareAttachmentsAndChoice.up(db);

		const col = db.collection(QUICK_COMPARES_COLLECTION);
		const migratedFile = await col.findOne({ _id: withFile });
		expect(migratedFile?.attachment).toBeUndefined();
		expect(migratedFile?.attachments).toEqual([file]);
		expect(migratedFile?.runs).toEqual([{ id: "r1", attachments: [file] }, { id: "r2" }]);

		expect((await col.findOne({ _id: withWinner }))?.choice).toEqual({ name: "Summarise tickets", chosenBy: createdBy, chosenAt: updatedAt });
		expect((await col.findOne({ _id: chosen }))?.choice).toEqual({ name: "Kept", chosenAt: updatedAt });
		const untouched = await col.findOne({ _id: plain });
		expect(untouched?.choice).toBeUndefined();
		expect(untouched?.attachments).toBeUndefined();
	});
});
