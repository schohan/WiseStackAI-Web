import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ReportService } from "../../../lib/modules/report/report.service.js";
import { REPORT_SNAPSHOTS_COLLECTION } from "../../../lib/modules/report/report.schema.js";

describe("ReportService", () => {
  let server: MongoMemoryServer;
  let client: MongoClient;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
  });

  afterAll(async () => {
    await client.close();
    await server.stop();
  });

  it("persists an immutable decision-audit snapshot and serializes JSON/CSV", async () => {
    const db = client.db("reports");
    const orgId = new ObjectId();
    const actorId = new ObjectId();
    await db.collection("auditLogs").insertOne({
      organizationId: orgId,
      actor: { userId: actorId, type: "user" },
      action: "recommendation.select",
      resourceType: "evaluation",
      resourceId: "=formula",
      timestamp: new Date("2026-09-29T12:00:00.000Z"),
    });
    const service = new ReportService(db, orgId);
    const snapshot = await service.generate("decision_audit", actorId);

    expect(snapshot.payload.entryCount).toBe(1);
    expect((await service.list())[0]._id).toEqual(snapshot._id);
    expect(JSON.parse(service.serialize(snapshot, "json")).type).toBe("decision_audit");
    expect(service.serialize(snapshot, "csv")).toContain("'=formula");
    expect(await db.collection(REPORT_SNAPSHOTS_COLLECTION).countDocuments()).toBe(1);
  });

  it("keeps report reads tenant scoped", async () => {
    const db = client.db("tenant-scope");
    const firstOrg = new ObjectId();
    const secondOrg = new ObjectId();
    const actorId = new ObjectId();
    const snapshot = await new ReportService(db, firstOrg).generate("decision_audit", actorId);

    expect(await new ReportService(db, secondOrg).get(snapshot._id)).toBeNull();
  });
});
