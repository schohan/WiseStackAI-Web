import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { canCreatePrompt, canReadPrompt, hasPermission, type PermissionContext } from "../../permissions";
import { PromptTemplateService } from "./prompt.service";

export interface PromptPageAccess {
  canRead: boolean;
  canCreate: boolean;
  canManageOrg: boolean;
}

export async function resolvePromptPageAccess(
  db: Db,
  orgId: string,
  userId: string,
  permCtx: PermissionContext,
): Promise<PromptPageAccess> {
  const canRead = canReadPrompt(permCtx);
  const canManageOrg = hasPermission(permCtx, "org.manage");
  let canCreate = canCreatePrompt(permCtx);
  if (canCreate && !canManageOrg && ObjectId.isValid(userId) && ObjectId.isValid(orgId)) {
    const banned = await new PromptTemplateService(db, new ObjectId(orgId)).isViewerWriteBanned({
      userId: new ObjectId(userId),
      canManageOrg,
    });
    if (banned) canCreate = false;
  }
  return { canRead, canCreate, canManageOrg };
}
