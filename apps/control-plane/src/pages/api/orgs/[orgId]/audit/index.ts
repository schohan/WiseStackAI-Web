import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { AUDIT_ACTIONS, type AuditAction } from "../../../../../lib/modules/audit/audit.schema";

export const prerender = false;

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, "audit.read");
  if (grant instanceof Response) return grant;

  const actionRaw = url.searchParams.get("action");
  const actorRaw = url.searchParams.get("actorId");
  if (actionRaw && !AUDIT_ACTIONS.includes(actionRaw as AuditAction)) {
    return Response.json({ error: "Invalid action filter", code: "VALIDATION_ERROR" }, { status: 400 });
  }
  if (actorRaw && !ObjectId.isValid(actorRaw)) {
    return Response.json({ error: "Invalid actor filter", code: "VALIDATION_ERROR" }, { status: 400 });
  }
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));
  const options = {
    ...(parseDate(url.searchParams.get("from")) ? { from: parseDate(url.searchParams.get("from"))! } : {}),
    ...(parseDate(url.searchParams.get("to")) ? { to: parseDate(url.searchParams.get("to"))! } : {}),
    ...(actionRaw ? { action: actionRaw as AuditAction } : {}),
    ...(actorRaw ? { actorId: new ObjectId(actorRaw) } : {}),
    ...(url.searchParams.get("resourceType") ? { resourceType: url.searchParams.get("resourceType")! } : {}),
    limit,
    offset,
  };
  const repo = new AuditLogRepository(db);
  const entries = await repo.findByOrg(orgId, options);
  return Response.json({
    entries,
    total: offset + entries.length,
    hasMore: entries.length === limit,
    limit,
    offset,
    appendOnly: true,
  });
}

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}
