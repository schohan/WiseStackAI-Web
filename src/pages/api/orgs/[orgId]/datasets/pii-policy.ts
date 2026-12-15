import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { AuditLogRepository } from "../../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { getPiiPolicy, savePiiPolicy } from "../../../../../lib/features/golden-datasets/workflows/datasets/pii-policy";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const read = await requirePermission(db, session.user.id, orgId, "dataset.read");
  if (read instanceof Response) return read;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  return json({ policy: await getPiiPolicy(db, orgId), canManage: !(manage instanceof Response) });
}

/** Body: { requireCleanScan: boolean }. Needs org.manage. */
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
  if (typeof body.requireCleanScan !== "boolean") {
    return json({ error: "requireCleanScan must be true or false", code: "VALIDATION_ERROR" }, 400);
  }
  const before = await getPiiPolicy(db, orgId);
  const policy = { requireCleanScan: body.requireCleanScan };
  await savePiiPolicy(db, orgId, policy);
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: new ObjectId(session.user.id), type: "user" },
      action: "org.pii_policy_update",
      resourceType: "organization",
      resourceId: orgId,
      before: { ...before },
      after: { ...policy },
      headers: request.headers,
    }),
  );
  return json({ policy });
}
