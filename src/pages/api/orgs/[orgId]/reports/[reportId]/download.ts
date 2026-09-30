import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../../lib/modules/audit/audit.helper";
import { enterpriseReportsEnabled, reportFeatureResponse } from "../../../../../../lib/modules/report/report-access";
import type { ReportFormat } from "../../../../../../lib/modules/report/report.schema";
import { ReportService } from "../../../../../../lib/modules/report/report.service";

export const prerender = false;

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, "report.export");
  if (grant instanceof Response) return grant;
  if (!(await enterpriseReportsEnabled(db, orgId))) return reportFeatureResponse();
  if (!params.reportId || !ObjectId.isValid(params.reportId)) {
    return Response.json({ error: "Invalid report ID", code: "VALIDATION_ERROR" }, { status: 400 });
  }
  const format = url.searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "csv") {
    return Response.json({ error: "Format must be json or csv", code: "VALIDATION_ERROR" }, { status: 400 });
  }
  const service = new ReportService(db, orgId);
  const snapshot = await service.get(new ObjectId(params.reportId));
  if (!snapshot) {
    return Response.json({ error: "Report not found", code: "NOT_FOUND" }, { status: 404 });
  }
  await new AuditLogRepository(db).log(createAuditEntry({
    organizationId: orgId,
    actor: { userId: new ObjectId(session.user.id), type: "user" },
    action: "report.export",
    resourceType: "reportSnapshot",
    resourceId: snapshot._id,
    after: { type: snapshot.type, format },
    headers: request.headers,
  }));
  const reportFormat = format as ReportFormat;
  return new Response(service.serialize(snapshot, reportFormat), {
    headers: {
      "content-type": reportFormat === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${snapshot.type}-${snapshot._id.toString()}.${reportFormat}"`,
      "cache-control": "private, no-store",
    },
  });
}
