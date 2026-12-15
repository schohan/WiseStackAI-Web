import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { enterpriseReportsEnabled, reportFeatureResponse } from "../../../../../lib/modules/report/report-access";
import { REPORT_TYPES, type ReportType } from "../../../../../lib/modules/report/report.schema";
import { ReportService } from "../../../../../lib/modules/report/report.service";

export const prerender = false;

async function context(params: APIContext["params"], request: Request, permission: "report.generate" | "report.export") {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, permission);
  if (grant instanceof Response) return grant;
  if (!(await enterpriseReportsEnabled(db, orgId))) return reportFeatureResponse();
  return { session, db, orgId };
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const ctx = await context(params, request, "report.export");
  if (ctx instanceof Response) return ctx;
  return Response.json({ reports: await new ReportService(ctx.db, ctx.orgId).list() });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const ctx = await context(params, request, "report.generate");
  if (ctx instanceof Response) return ctx;
  const body = await request.json().catch(() => null) as { type?: unknown } | null;
  if (!body || typeof body.type !== "string" || !REPORT_TYPES.includes(body.type as ReportType)) {
    return Response.json({ error: "Invalid report type", code: "VALIDATION_ERROR" }, { status: 400 });
  }
  const actorId = new ObjectId(ctx.session.user.id);
  const snapshot = await new ReportService(ctx.db, ctx.orgId).generate(body.type as ReportType, actorId);
  await new AuditLogRepository(ctx.db).log(createAuditEntry({
    organizationId: ctx.orgId,
    actor: { userId: actorId, type: "user" },
    action: "report.generate",
    resourceType: "reportSnapshot",
    resourceId: snapshot._id,
    after: { type: snapshot.type, schemaVersion: snapshot.schemaVersion, generatedAt: snapshot.generatedAt },
    headers: request.headers,
  }));
  const { payload: _payload, ...metadata } = snapshot;
  return Response.json(metadata, { status: 201 });
}
