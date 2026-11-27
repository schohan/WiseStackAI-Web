import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { requireSuperadmin } from "../../../../../lib/middleware";
import { getPermissionsForUserInOrg } from "../../../../../lib/middleware/rbac";
import { hasPermission } from "../../../../../lib/permissions";
import {
  jsonResponse,
  promptService,
  withPromptAuth,
} from "../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, null);
  if (auth instanceof Response) return auth;

  const superadminCheck = await requireSuperadmin(auth.db, auth.session.user.id);
  const isSuperadmin = !(superadminCheck instanceof Response);
  const permissionKeys = isSuperadmin
    ? []
    : await getPermissionsForUserInOrg(auth.db, auth.session.user.id, auth.orgId);
  const permCtx = { permissionKeys, isSuperadmin };
  const canManageOrg = hasPermission(permCtx, "org.manage");
  const canRead = hasPermission(permCtx, "prompt.read");
  let canCreate = hasPermission(permCtx, "prompt.create");
  if (canCreate && !canManageOrg) {
    const banned = await promptService(auth.db, auth.orgId).isViewerWriteBanned({
      userId: new ObjectId(auth.session.user.id),
      canManageOrg,
    });
    if (banned) canCreate = false;
  }

  return jsonResponse({ canRead, canCreate, canManageOrg });
}
