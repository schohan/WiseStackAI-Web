import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";

const deleted: string[] = [];
vi.mock("../../../../modules/file-storage", () => ({
  getFileStorageProvider: () => ({
    delete: async (ref: { storageKey: string }) => {
      deleted.push(ref.storageKey);
    },
  }),
}));

const { CaseFileService, detectCaseFileType, purgeExpiredCaseFiles } = await import("./case-files");

describe("case files", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("case-files"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  it("detects the real type from the first bytes", () => {
    expect(detectCaseFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(detectCaseFileType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(detectCaseFileType(Buffer.from("not an image"))).toBeNull();
  });

  it("expires case files older than each organisation's retention, keeping the rows", async () => {
    const now = new Date("2026-11-30T00:00:00Z");
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const kept = new ObjectId();
    const unlimited = new ObjectId();
    await db.collection("organizations").insertMany([
      { _id: kept, settings: { operational: { fileRetentionDays: 30 } } },
      { _id: unlimited, settings: { operational: { fileRetentionDays: null } } },
    ]);
    const file = (organizationId: ObjectId, key: string, createdAt: Date, purpose?: "case_file") => ({
      _id: new ObjectId(),
      organizationId,
      teamId: null,
      createdBy: new ObjectId(),
      originalName: `${key}.png`,
      mimeType: "image/png",
      sizeBytes: 10,
      storageProvider: "local",
      storageKey: key,
      status: "uploaded",
      ...(purpose ? { purpose } : {}),
      createdAt,
      updatedAt: createdAt,
    });
    const old = file(kept, "old", daysAgo(31), "case_file");
    await db.collection("datasetSourceDocuments").insertMany([
      old,
      file(kept, "recent", daysAgo(5), "case_file"),
      file(kept, "synthesis-source", daysAgo(90)),
      file(unlimited, "forever", daysAgo(900), "case_file"),
    ]);

    expect(await purgeExpiredCaseFiles(db, now)).toEqual({ expired: 1 });
    expect(deleted).toEqual(["old"]);
    expect((await db.collection("datasetSourceDocuments").findOne({ _id: old._id }))?.status).toBe("expired");
    // An expired file can no longer be found or linked.
    expect(await new CaseFileService(db, kept).find(old._id.toString())).toBeNull();
    expect(await purgeExpiredCaseFiles(db, now)).toEqual({ expired: 0 });
  });
});
