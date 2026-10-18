import type { APIContext } from "astro";
import {
  requireAuth,
  requireSuperadmin,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { getPermissionsForUserInOrg } from "../../../../../lib/middleware/rbac";
import { getMongoDb } from "../../../../../lib/db-config";
import { modelMatcherOpenForViewer } from "../../../../../lib/features/model-matcher/workflows/matcher/model-matcher-access";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { jsonResponse } from "../../../../../lib/features/model-matcher/workflows/matcher/model-matcher-http";
import { hasPermission } from "../../../../../lib/permissions";

export const prerender = false;

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const flags = new SystemConfigService(db);
  const flagEnabled = await flags.isFeatureEnabled(orgId, "enableModelMatcher");

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  const isSuperadmin = !(superadminCheck instanceof Response);
  const enabled = modelMatcherOpenForViewer(flagEnabled, isSuperadmin);

  const permissionKeys = await getPermissionsForUserInOrg(
    db,
    session.user.id,
    orgId,
  );

  const permCtx = { permissionKeys, isSuperadmin };
  return jsonResponse({
    enabled,
    canRead: enabled && hasPermission(permCtx, "modelMatcher.read"),
    canRun: enabled && hasPermission(permCtx, "modelMatcher.run"),
  });
}
