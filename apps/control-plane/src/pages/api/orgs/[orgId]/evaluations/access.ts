import type { APIContext } from "astro";
import {
  requireAuth,
  requireSuperadmin,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { getPermissionsForUserInOrg } from "../../../../../lib/middleware/rbac";
import { getMongoDb } from "../../../../../lib/db-config";
import { isEvaluationsEnabled } from "../../../../../lib/features/evaluations/workflows/runs/evaluation-access";
import { hasPermission } from "../../../../../lib/permissions";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const enabled = await isEvaluationsEnabled(db, orgId);
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  const isSuperadmin = !(superadminCheck instanceof Response);
  const permissionKeys = await getPermissionsForUserInOrg(db, session.user.id, orgId);
  const permCtx = { permissionKeys, isSuperadmin };

  return jsonResponse({
    enabled,
    canRead: enabled && hasPermission(permCtx, "evaluation.read"),
    canRun: enabled && hasPermission(permCtx, "evaluation.run"),
  });
}
