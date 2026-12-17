import { MongoClient, ObjectId, type Db } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import type { QuickCompareDocument } from "./quick-compare.schema";
import { saveCaseTarget } from "./save-as-case-target";
import { quickCompareCase, SaveAsCaseError, saveQuickCompareAsCase } from "./save-as-case";

const trial = {
  _id: new ObjectId("6b0c7f93b3baa4de8e21d4fc"),
  prompt: "What is the total on this receipt?",
  attachments: [{ fileId: "6b0c7f93b3baa4de8e21d4fa", name: "receipt.png", mimeType: "image/png", sizeBytes: 10 }],
  runs: [],
};

describe("quickCompareCase", () => {
  it("keeps the prompt, the attached image and the answer for an image question", () => {
    const sample = quickCompareCase(trial, " $12.50 ", "question_answering");
    expect(sample).toMatchObject({
      id: "qc-6b0c7f93b3baa4de8e21d4fc-1",
      kind: "text_generation",
      input: "What is the total on this receipt?",
      expected: { type: "equals", value: "$12.50" },
      reference: "$12.50",
      files: [{ fileId: "6b0c7f93b3baa4de8e21d4fa", name: "receipt.png", mimeType: "image/png" }],
      metadata: { quickCompareId: "6b0c7f93b3baa4de8e21d4fc" },
    });
    expect(GoldenDatasetService.parseSamples([sample], "json")).toEqual([sample]);
  });

  it("stores extraction answers as JSON fields and refuses text", () => {
    const sample = quickCompareCase(trial, '{"total": "$12.50", "merchant": "Blue Bottle"}', "field_extraction");
    expect(sample.kind).toBe("structured_output");
    expect(sample.expected).toEqual({ type: "equals", value: { total: "$12.50", merchant: "Blue Bottle" } });
    expect(GoldenDatasetService.parseSamples([sample], "json")).toEqual([sample]);
    expect(() => quickCompareCase(trial, "$12.50", "field_extraction")).toThrow(SaveAsCaseError);
    expect(() => quickCompareCase(trial, "  ", "question_answering")).toThrow(/expected answer/);
  });

  it("gives each run its own case id", () => {
    expect(quickCompareCase({ ...trial, runs: [{} as never, {} as never] }, "x", "question_answering").id).toBe("qc-6b0c7f93b3baa4de8e21d4fc-3");
  });
});

describe("saveCaseTarget", () => {
  const extraction = { _id: "ds-extract", name: "Custom Dataset from Test Cases", taskType: "field_extraction" };
  const image = { _id: "ds-image", name: "Receipt questions", taskType: "question_answering" };

  it("selects the dataset that already holds this Quick Compare, including its kind", () => {
    expect(saveCaseTarget([image, extraction], "question_answering", extraction._id)).toEqual({
      taskType: "field_extraction",
      target: extraction._id,
    });
  });

  it("keeps the chosen kind when nothing from this Quick Compare is saved yet", () => {
    expect(saveCaseTarget([extraction], "question_answering", null)).toEqual({ taskType: "question_answering", target: "new" });
    expect(saveCaseTarget([image, extraction], "question_answering", null).target).toBe(image._id);
  });
});

describe("saveQuickCompareAsCase", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const trialId = new ObjectId();
  const projectId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };
  const name = "Custom Dataset from Test Cases";

  function compare(runs: unknown[] = []): QuickCompareDocument {
    return {
      _id: trialId,
      projectId,
      teamId,
      prompt: "what is in there?",
      attachments: [{ fileId: "file", name: "receipt.pdf", mimeType: "application/pdf" }],
      runs,
    } as QuickCompareDocument;
  }

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("save-as-case"));
    await db.collection("projects").insertOne({
      _id: projectId,
      organizationId: orgId,
      teamId,
      name: "Receipts",
      requirements: { taskType: "general" },
      visibility: "team",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  afterAll(async () => {
    await client.close();
    await server.stop();
  });

  it("adds a later run to the dataset saved from the first run, and refuses a different kind with the same name", async () => {
    const first = await saveQuickCompareAsCase(
      db,
      orgId,
      compare(),
      { reference: '{"total":"$12.50"}', taskType: "field_extraction", newDatasetName: name },
      ctx,
    );
    expect(first.taskType).toBe("field_extraction");

    const second = await saveQuickCompareAsCase(
      db,
      orgId,
      compare([{}]),
      { reference: '{"total":"$14.00"}', taskType: "field_extraction", newDatasetName: name },
      ctx,
    );
    expect(second._id.equals(first._id)).toBe(true);
    expect(second.currentVersion).toBe(2);
    const stored = await new GoldenDatasetService(db, orgId).getVersionSamples(second._id, 2, 0, 10);
    expect(stored.samples.map((sample) => sample.id)).toEqual([
      `qc-${trialId.toString()}-1`,
      `qc-${trialId.toString()}-2`,
    ]);

    const linked = await new GoldenDatasetService(db, orgId).findDatasetForQuickCompare(trialId.toString());
    expect(linked?._id.equals(first._id)).toBe(true);

    await expect(saveQuickCompareAsCase(
      db,
      orgId,
      compare([{}, {}]),
      { reference: "a receipt", taskType: "question_answering", newDatasetName: name },
      ctx,
    )).rejects.toThrow(`A dataset named "${name}" already exists`);
  });
});
