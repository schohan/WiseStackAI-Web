import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../../../../test/helpers/mongodb.js";
import { canReadCaseFile } from "./case-file-access";

let db: Db;
const orgId = new ObjectId();
const owner = new ObjectId();
const uploader = new ObjectId();
const colleague = new ObjectId();
const privateProject = new ObjectId();
const sharedProject = new ObjectId();

async function project(_id: ObjectId, visibility: "private" | "org") {
  await db.collection("projects").insertOne({
    _id,
    organizationId: orgId,
    name: _id.toString(),
    visibility,
    createdBy: owner,
    ownerId: owner,
    createdAt: new Date(),
  });
}

/** A dataset in the project whose latest version has one case using the file. */
async function datasetUsing(projectId: ObjectId, fileId: ObjectId) {
  const datasetId = new ObjectId();
  await db.collection("goldenDatasets").insertOne({ _id: datasetId, organizationId: orgId, projectId, name: "d" });
  await db.collection("goldenDatasetVersions").insertOne({
    datasetId,
    organizationId: orgId,
    version: 1,
    samples: [{ id: "c1", input: "x", files: [{ fileId: fileId.toString(), name: "a.png", mimeType: "image/png" }] }],
  });
}

const file = (createdBy = uploader) => ({ _id: new ObjectId(), createdBy });

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  await project(privateProject, "private");
  await project(sharedProject, "org");
});

describe("canReadCaseFile", () => {
  it("lets the uploader see their own file, used or not", async () => {
    expect(await canReadCaseFile(db, orgId, uploader, file())).toBe(true);
  });

  it("hides a file used only in another member's private project", async () => {
    const f = file();
    await datasetUsing(privateProject, f._id);
    expect(await canReadCaseFile(db, orgId, colleague, f)).toBe(false);
    expect(await canReadCaseFile(db, orgId, owner, f)).toBe(true);
  });

  it("shows a file used in a project the member can see", async () => {
    const f = file();
    await datasetUsing(privateProject, f._id);
    await db.collection("quickCompares").insertOne({
      organizationId: orgId,
      projectId: sharedProject,
      attachments: [{ fileId: f._id.toString(), name: "a.png", mimeType: "image/png" }],
    });
    expect(await canReadCaseFile(db, orgId, colleague, f)).toBe(true);
  });

  it("follows image synthesis jobs and earlier Quick Compare runs", async () => {
    const fromJob = file();
    await db.collection("goldenSynthesisJobs").insertOne({ organizationId: orgId, projectId: sharedProject, documentIds: [fromJob._id] });
    expect(await canReadCaseFile(db, orgId, colleague, fromJob)).toBe(true);

    const fromRun = file();
    await db.collection("quickCompares").insertOne({
      organizationId: orgId,
      projectId: sharedProject,
      runs: [{ attachments: [{ fileId: fromRun._id.toString(), name: "b.png", mimeType: "image/png" }] }],
    });
    expect(await canReadCaseFile(db, orgId, colleague, fromRun)).toBe(true);
  });

  it("hides another member's file that nothing uses yet, and ignores other orgs' references", async () => {
    const f = file();
    await db.collection("quickCompares").insertOne({
      organizationId: new ObjectId(),
      projectId: sharedProject,
      attachments: [{ fileId: f._id.toString(), name: "a.png", mimeType: "image/png" }],
    });
    expect(await canReadCaseFile(db, orgId, colleague, f)).toBe(false);
  });
});
