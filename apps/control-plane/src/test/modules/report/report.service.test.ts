import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ReportService } from "../../../lib/modules/report/report.service.js";
import { REPORT_SNAPSHOTS_COLLECTION } from "../../../lib/modules/report/report.schema.js";
import { PRESETS_COLLECTION } from "../../../lib/modules/presets/preset.schema.js";

describe("Audit-Ready Reports", () => {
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
      resourceType: "benchmark",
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
    await db.collection("auditLogs").deleteMany({ organizationId: orgId });
    expect((await service.get(snapshot._id))?.payload).toMatchObject({ entryCount: 1 });
  });

  it("keeps report reads tenant scoped", async () => {
    const db = client.db("tenant-scope");
    const firstOrg = new ObjectId();
    const secondOrg = new ObjectId();
    const actorId = new ObjectId();
    const snapshot = await new ReportService(db, firstOrg).generate("decision_audit", actorId);

    expect(await new ReportService(db, secondOrg).get(snapshot._id)).toBeNull();
    expect(await new ReportService(db, secondOrg).list()).toEqual([]);
  });

  it("exports conformity findings when an approved model is missing from the registry", async () => {
    const db = client.db("conformity-report");
    const orgId = new ObjectId();
    const modelId = String(new ObjectId());
    await db.collection("benchmarks").insertOne({
      organizationId: orgId, updatedAt: new Date(), approvedModel: { modelId },
    });
    const service = new ReportService(db, orgId);
    const report = await service.generate("compliance_conformity", new ObjectId());

    expect(JSON.parse(service.serialize(report, "json")).payload.posture).toMatchObject({
      counts: { compliant: 0, noncompliant: 0, manualReview: 1 },
      approvedModels: [{ modelId, policyEvaluation: { decision: "manual_review" } }],
    });
    expect(service.serialize(report, "csv")).toContain(modelId);
    expect(service.serialize(report, "csv")).toContain("manual_review");
  });

  it("exports cost planning for an unpriced workspace and excludes archived workspaces", async () => {
    const db = client.db("cost-planning-report");
    const orgId = new ObjectId();
    const workspaceId = new ObjectId();
    await db.collection("organizations").insertOne({ _id: orgId, plan: "enterprise", featureFlags: {} });
    await db.collection(PRESETS_COLLECTION).insertMany([
      {
        _id: workspaceId, organizationId: orgId, presetKind: "workspace", name: 'Planning, "EU"',
        requirements: { taskType: "classification" },
      },
      { organizationId: orgId, presetKind: "workspace", status: "archived", name: "Archived workspace" },
    ]);
    const service = new ReportService(db, orgId);
    const report = await service.generate("cost_planning", new ObjectId());

    expect(JSON.parse(service.serialize(report, "json")).payload).toMatchObject({
      workspaceProjections: [{ workspaceId: String(workspaceId), projectedEconomics: null }],
      portfolioProjections: { projectedWorkspaceCount: 0, projectionUnavailableCount: 1 },
      platformCredits: { kind: "platform_credits" },
    });
    const csv = service.serialize(report, "csv");
    expect(csv).toContain('"Planning, ""EU"""');
    expect(csv).not.toContain("Archived workspace");
  });
});
