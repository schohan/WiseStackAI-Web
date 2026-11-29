import type { APIContext } from "astro";
import {
  requireAuth,
  requireSuperadmin,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { getPermissionsForUserInOrg } from "../../../../../lib/middleware/rbac";
import { getMongoDb } from "../../../../../lib/db-config";
import { quickCompareOpenForViewer } from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-access";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { jsonResponse } from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { hasPermission } from "../../../../../lib/permissions";

export const prerender = false;

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const flags = new SystemConfigService(db);
  const flagEnabled = await flags.isFeatureEnabled(orgId, "enableQuickCompare");
  const enabled = quickCompareOpenForViewer(flagEnabled);

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  const isSuperadmin = !(superadminCheck instanceof Response);

  const permissionKeys = await getPermissionsForUserInOrg(
    db,
    session.user.id,
    orgId,
  );

  const permCtx = { permissionKeys, isSuperadmin };
  return jsonResponse({
    enabled,
    canRead: enabled && hasPermission(permCtx, "quickCompare.read"),
    canRun: enabled && hasPermission(permCtx, "quickCompare.run"),
  });
}
