import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import {
  AUDIT_EXPORT_MAX,
  auditEntriesToCsv,
  parseAuditQuery,
  redactAuditEntry,
} from "../../../../../lib/modules/audit/audit-query";

export const prerender = false;

/**
 * Exports the filtered audit log as CSV or JSON (`format=csv|json`), up to AUDIT_EXPORT_MAX rows.
 * Needs `audit.export`; the export itself is audit-logged.
 */
export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, "audit.export");
  if (grant instanceof Response) return grant;

  const format = url.searchParams.get("format") === "json" ? "json" : "csv";
  const options = await parseAuditQuery(db, orgId, url.searchParams, { limit: AUDIT_EXPORT_MAX, offset: 0 });
  if ("error" in options) return Response.json({ error: options.error, code: "VALIDATION_ERROR" }, { status: 400 });

  const repo = new AuditLogRepository(db);
  const entries = (await repo.findByOrg(orgId, options)).map(redactAuditEntry);
  const filters = Object.fromEntries([...url.searchParams.entries()].filter(([key]) => key !== "format"));
  await repo.log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: new ObjectId(session.user.id), type: "user" },
      action: "audit.export",
      resourceType: "auditLog",
      resourceId: null,
      after: { format, rows: entries.length, truncated: entries.length === AUDIT_EXPORT_MAX, filters },
      headers: request.headers,
    }),
  );

  const stamp = new Date().toISOString().slice(0, 10);
  const headers = {
    "Content-Disposition": `attachment; filename="audit-log-${stamp}.${format}"`,
    "Cache-Control": "no-store",
    ...(entries.length === AUDIT_EXPORT_MAX ? { "X-Export-Truncated": "true" } : {}),
  };
  if (format === "json") {
    return new Response(JSON.stringify({ generatedAt: new Date().toISOString(), filters, entries }, null, 2), {
      headers: { ...headers, "Content-Type": "application/json" },
    });
  }
  return new Response(auditEntriesToCsv(entries), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
}
