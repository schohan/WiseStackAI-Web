import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../modules/audit/audit.repository";
import { createAuditEntry } from "../modules/audit/audit.helper";
import { SystemConfigService } from "../modules/system-config/system-config.service";
import { ConfigNotFoundError } from "../modules/system-config/system-config.schema";
import type { PermissionKey } from "../modules/rbac/rbac.schema";
import type { ApiKeyAuthSession } from "./auth";

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * enableApiAccess as the platform resolves it (plan default, superadmin release and org overrides).
 * Never `organizations.featureFlags`, which is only a copy made when the org was created.
 */
async function apiAccessDisabled(db: Db, session: ApiKeyAuthSession): Promise<Response | null> {
  const enabled = await new SystemConfigService(db)
    .isFeatureEnabled(new ObjectId(session.apiKey.organizationId), "enableApiAccess")
    .catch((err: unknown) => {
      // A key whose org is gone has no access.
      if (err instanceof ConfigNotFoundError) return false;
      throw err;
    });
  if (enabled) return null;
  return errorResponse(
    "API access is not enabled for this organization",
    "API_ACCESS_DISABLED",
    403,
  );
}

/**
 * Org binding, key permission, and enableApiAccess.
 * The creator's role is checked separately so cookie sessions stay unchanged.
 */
export async function assertApiKeyGrant(
  db: Db,
  session: ApiKeyAuthSession,
  orgId: string | ObjectId,
  permission: PermissionKey,
): Promise<Response | null> {
  const target = typeof orgId === "string" ? orgId : orgId.toString();
  if (session.apiKey.organizationId !== target) {
    return errorResponse(
      "API key is not valid for this organization",
      "ORG_MISMATCH",
      403,
    );
  }

  const disabled = await apiAccessDisabled(db, session);
  if (disabled) return disabled;

  if (!session.apiKey.permissions.includes(permission)) {
    return errorResponse(
      "API key does not include this permission",
      "KEY_PERMISSION_DENIED",
      403,
    );
  }

  return null;
}

/** enableApiAccess and a live key, without requiring a specific product permission. */
export async function assertApiAccessEnabled(
  db: Db,
  session: ApiKeyAuthSession,
): Promise<Response | null> {
  const disabled = await apiAccessDisabled(db, session);
  if (disabled) return disabled;
  return null;
}

export async function auditMachineCall(
  db: Db,
  session: ApiKeyAuthSession,
  orgId: string | ObjectId,
  permission: string,
  headers: Headers = new Headers(),
): Promise<void> {
  const orgOid = typeof orgId === "string" ? new ObjectId(orgId) : orgId;
  const repo = new AuditLogRepository(db);
  await repo.log(
    createAuditEntry({
      organizationId: orgOid,
      actor: {
        userId: new ObjectId(session.user.id),
        type: "apikey",
      },
      action: "apikey.use",
      resourceType: "apiKey",
      resourceId: session.apiKey.id,
      after: { keyId: session.apiKey.id, permission },
      headers,
    }),
  );
}
