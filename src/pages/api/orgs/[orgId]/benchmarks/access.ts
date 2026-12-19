import type { APIContext } from "astro";
import {
  requireAuth,
  requireSuperadmin,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { getPermissionsForUserInOrg } from "../../../../../lib/middleware/rbac";
import { getMongoDb } from "../../../../../lib/db-config";
import { isBenchmarksEnabled } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark-access";
import { BillingRepository } from "../../../../../lib/features/billing/workflows/accounts/billing.repository";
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

  const enabled = await isBenchmarksEnabled(db, orgId);
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  const isSuperadmin = !(superadminCheck instanceof Response);
  const permissionKeys = await getPermissionsForUserInOrg(db, session.user.id, orgId);
  const permCtx = { permissionKeys, isSuperadmin };

  const canRun = enabled && hasPermission(permCtx, "benchmark.run");
  return jsonResponse({
    enabled,
    canRead: enabled && hasPermission(permCtx, "benchmark.read"),
    canRun,
    // Anyone who can spend the credits may see how many are left; running out says so anyway.
    ...(canRun ? { creditBalance: await new BillingRepository(db, orgId).getBalance() } : {}),
    canAddCredits: hasPermission(permCtx, "billing.manage"),
  });
}
