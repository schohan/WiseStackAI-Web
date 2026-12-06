import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../lib/middleware";
import { AuditLogRepository } from "../../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../../lib/modules/audit/audit.helper";
import { readModelAccess } from "../../../../lib/find/model-access";
import {
  getModelAccess,
  loadActiveRegistryRows,
  modelAccessOptions,
  saveModelAccess,
} from "../../../../lib/modules/model-access/model-access";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * The org's model access lists. Any member can read them (the pickers apply them). With
 * `?options=1`, also returns the creators and hosts in the active registry for the settings page.
 */
export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  const access = await getModelAccess(db, orgId);
  if (url.searchParams.get("options") !== "1") {
    return json({ access, canManage: !(manage instanceof Response) });
  }
  const options = modelAccessOptions(await loadActiveRegistryRows(db));
  return json({ access, canManage: !(manage instanceof Response), ...options });
}

/** Body: { creators: { mode, ids }, hosts: { mode, ids } }. Needs org.manage. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  if (manage instanceof Response) return manage;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const access = body == null ? null : readModelAccess(body);
  if (!access) {
    return json(
      { error: "Each list needs a mode of allow or deny and up to 500 ids.", code: "VALIDATION_ERROR" },
      400,
    );
  }
  const before = await getModelAccess(db, orgId);
  await saveModelAccess(db, orgId, access);
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: new ObjectId(session.user.id), type: "user" },
      action: "org.model_access_update",
      resourceType: "organization",
      resourceId: orgId,
      before: { ...before },
      after: { ...access },
      headers: request.headers,
    }),
  );
  return json({ access });
}
