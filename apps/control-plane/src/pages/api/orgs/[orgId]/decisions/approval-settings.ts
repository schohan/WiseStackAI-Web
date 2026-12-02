import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { AUTH_COLLECTIONS } from "../../../../../lib/modules/auth/auth.schema";
import { approversFor } from "../../../../../lib/modules/notification/notification-recipients";
import {
  getApprovalSettings,
  parseApprovalSettings,
  saveApprovalSettings,
  type DecisionApprovalSettings,
} from "../../../../../lib/features/benchmarks/workflows/runs/approval-settings";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function toResponse(settings: DecisionApprovalSettings) {
  return { ...settings, approverIds: settings.approverIds.map(String) };
}

/** The org's decision approval settings, with the members who could be named as approvers. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const read = await requirePermission(db, session.user.id, orgId, "benchmark.read");
  if (read instanceof Response) return read;

  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  const ids = await approversFor(db, orgId, null, { anyTeam: true });
  const users = await db
    .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
    .find({ _id: { $in: ids } }, { projection: { name: 1, email: 1 } })
    .toArray();
  return json({
    settings: toResponse(await getApprovalSettings(db, orgId)),
    eligibleApprovers: users
      .map((u) => ({ id: u._id.toString(), name: u.name || u.email || "Member", email: u.email ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    canManage: !(manage instanceof Response),
  });
}

/** Replace the settings. Body: { approverMode, approverIds, allowSelfApproval, requireApproval }. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  if (manage instanceof Response) return manage;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const parsed = await parseApprovalSettings(db, orgId, body);
  if ("error" in parsed) return json({ error: parsed.error, code: "VALIDATION_ERROR" }, 400);

  const before = await getApprovalSettings(db, orgId);
  await saveApprovalSettings(db, orgId, parsed);
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: new ObjectId(session.user.id), type: "user" },
      action: "decision.approval_settings_update",
      resourceType: "organization",
      resourceId: orgId,
      before: toResponse(before),
      after: toResponse(parsed),
      headers: request.headers,
    }),
  );
  return json({ settings: toResponse(parsed) });
}
