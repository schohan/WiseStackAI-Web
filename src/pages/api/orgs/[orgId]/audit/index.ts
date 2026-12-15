import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { parseAuditQuery, redactAuditEntry } from "../../../../../lib/modules/audit/audit-query";

export const prerender = false;

/** The org's audit log, newest first. Secrets and dataset content in payloads are masked. */
export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, "audit.read");
  if (grant instanceof Response) return grant;

  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));
  const options = await parseAuditQuery(db, orgId, url.searchParams, { limit, offset });
  if ("error" in options) return Response.json({ error: options.error, code: "VALIDATION_ERROR" }, { status: 400 });
  const entries = await new AuditLogRepository(db).findByOrg(orgId, options);
  return Response.json({
    entries: entries.map(redactAuditEntry),
    total: offset + entries.length,
    hasMore: entries.length === limit,
    limit,
    offset,
    appendOnly: true,
  });
}
