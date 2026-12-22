import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { ComplianceService } from "../compliance/compliance.service";
import { PortfolioPlanningService } from "../../features/finops/workflows/portfolio/portfolio-planning.service";
import type { CompliancePolicyDocument } from "../compliance/compliance.schema";
import {
  REPORT_SNAPSHOTS_COLLECTION,
  type ReportFormat,
  type ReportSnapshotDocument,
  type ReportType,
} from "./report.schema";

export class ReportService {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async generate(type: ReportType, actorId: ObjectId): Promise<ReportSnapshotDocument> {
    const generatedAt = new Date();
    const payload = await this.buildPayload(type, generatedAt);
    const document = {
      organizationId: this.orgId,
      type,
      schemaVersion: 1 as const,
      generatedAt,
      generatedBy: actorId,
      payload,
    };
    const result = await this.db
      .collection<Omit<ReportSnapshotDocument, "_id">>(REPORT_SNAPSHOTS_COLLECTION)
      .insertOne(document);
    return { _id: result.insertedId, ...document };
  }

  async list(): Promise<Array<Omit<ReportSnapshotDocument, "payload">>> {
    return this.db
      .collection<ReportSnapshotDocument>(REPORT_SNAPSHOTS_COLLECTION)
      .find({ organizationId: this.orgId })
      .project({ payload: 0 })
      .sort({ generatedAt: -1 })
      .limit(100)
      .toArray() as Promise<Array<Omit<ReportSnapshotDocument, "payload">>>;
  }

  get(id: ObjectId): Promise<ReportSnapshotDocument | null> {
    return this.db.collection<ReportSnapshotDocument>(REPORT_SNAPSHOTS_COLLECTION).findOne({
      _id: id,
      organizationId: this.orgId,
    });
  }

  serialize(snapshot: ReportSnapshotDocument, format: ReportFormat): string {
    if (format === "json") return JSON.stringify(snapshot, null, 2);
    const rows = csvRows(snapshot);
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    return [
      columns.map(csvCell).join(","),
      ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(",")),
    ].join("\n");
  }

  private async buildPayload(type: ReportType, generatedAt: Date): Promise<Record<string, unknown>> {
    if (type === "cost_planning") {
      const dashboard = await new PortfolioPlanningService(this.db, this.orgId).getDashboard();
      return {
        reportBasis: "Immutable point-in-time portfolio planning snapshot",
        generatedAt,
        assumptions: dashboard.projects.map((project) => ({
          projectId: project.projectId,
          workload: project.workload,
          assumptions: project.projectedEconomics?.assumptions ?? [],
          methodologyVersion: project.projectedEconomics?.methodologyVersion ?? null,
        })),
        portfolioProjections: dashboard.summary,
        projectProjections: dashboard.projects.map((project) => ({
          projectId: project.projectId,
          projectName: project.projectName,
          approvedModels: project.approvals.map(({ benchmarkId, scenarioLabel, modelId, modelName, tier, projectedEconomics }) => ({
            benchmarkId, scenarioLabel, modelId, modelName, tier, projectedEconomics,
          })),
          projectedEconomics: project.projectedEconomics,
        })),
        observedTests: dashboard.projects.map((project) => ({
          projectId: project.projectId,
          approvedModels: project.approvals.map(({ modelId, observedTestRunEconomics }) => ({ modelId, observedTestRunEconomics })),
        })),
        alternatives: dashboard.projects.map((project) => ({
          projectId: project.projectId,
          approvedModels: project.approvals.map(({ modelId, alternatives }) => ({ modelId, alternatives })),
        })),
        platformCredits: dashboard.wiseStackCredits,
        costCategoryNotice:
          "Platform credits are separate from projected inference costs and observed test-run costs.",
      };
    }
    if (type === "decision_audit") {
      const entries = await new AuditLogRepository(this.db).findByOrg(this.orgId, {
        limit: 10_000,
        offset: 0,
      });
      return {
        reportBasis: "Append-only organization decision and governance audit history",
        generatedAt,
        entryCount: entries.length,
        entries,
      };
    }
    const compliance = new ComplianceService(this.db, this.orgId);
    const [posture, policies] = await Promise.all([
      compliance.getPosture(),
      compliance.listPolicies(),
    ]);
    return {
      reportBasis: "Current registry metadata evaluated against current active policies",
      generatedAt,
      posture,
      policies: policies.map(serializePolicy),
    };
  }
}

function serializePolicy(policy: CompliancePolicyDocument): Record<string, unknown> {
  return {
    id: policy._id.toString(),
    name: policy.name,
    description: policy.description ?? null,
    frameworks: policy.frameworks,
    allowedRegions: policy.allowedRegions,
    deniedRegions: policy.deniedRegions,
    status: policy.status,
    updatedAt: policy.updatedAt,
  };
}

function csvRows(snapshot: ReportSnapshotDocument): Array<Record<string, unknown>> {
  const payload = snapshot.payload;
  const base = {
    reportId: snapshot._id.toString(),
    reportType: snapshot.type,
    schemaVersion: snapshot.schemaVersion,
    generatedAt: snapshot.generatedAt.toISOString(),
  };
  if (snapshot.type === "decision_audit") {
    const entries = Array.isArray(payload.entries) ? payload.entries : [];
    return entries.map((entry) => ({ ...base, ...(entry as Record<string, unknown>) }));
  }
  if (snapshot.type === "compliance_conformity") {
    const posture = payload.posture as { approvedModels?: unknown[] } | undefined;
    return (posture?.approvedModels ?? []).map((approvedModel) => ({
      ...base,
      ...(approvedModel as Record<string, unknown>),
    }));
  }
  const projections = Array.isArray(payload.projectProjections)
    ? payload.projectProjections
    : [];
  const assumptions = new Map(
    (Array.isArray(payload.assumptions) ? payload.assumptions : []).map((value) => {
      const row = value as Record<string, unknown>;
      return [String(row.projectId), row];
    }),
  );
  return projections.map((projection) => {
    const row = projection as Record<string, unknown>;
    return { ...base, ...row, assumptions: assumptions.get(String(row.projectId)) };
  });
}

function csvCell(value: unknown): string {
  let text =
    value == null
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
