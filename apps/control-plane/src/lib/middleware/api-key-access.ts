import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../modules/audit/audit.repository";
import { createAuditEntry } from "../modules/audit/audit.helper";
import { ORGANIZATIONS_COLLECTION } from "../modules/organization/organization.schema";
import type { PermissionKey } from "../modules/rbac/rbac.schema";
import type { ApiKeyAuthSession } from "./auth";

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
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

  const org = await db.collection(ORGANIZATIONS_COLLECTION).findOne({
    _id: new ObjectId(session.apiKey.organizationId),
  });
  if (org?.featureFlags?.enableApiAccess !== true) {
    return errorResponse(
      "API access is not enabled for this organization",
      "API_ACCESS_DISABLED",
      403,
    );
  }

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
  const org = await db.collection(ORGANIZATIONS_COLLECTION).findOne({
    _id: new ObjectId(session.apiKey.organizationId),
  });
  if (org?.featureFlags?.enableApiAccess !== true) {
    return errorResponse(
      "API access is not enabled for this organization",
      "API_ACCESS_DISABLED",
      403,
    );
  }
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
