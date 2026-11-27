import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { getAuth } from "../../../lib/auth";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema";
import { AuditLogRepository } from "../../../lib/modules/audit/audit.repository";
import { createAuditEntry } from "../../../lib/modules/audit/audit.helper";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * POST /api/account/restore
 * Restore the current user's soft-deleted account (UC-1.11).
 * Callable with the same session used when the user sees "Account deleted" (e.g. after logging in again).
 * Does not use requireAuth so that deleted users can call it.
 */
export async function POST({ request }: APIContext): Promise<Response> {
  let session: { user: { id: string; email?: string } } | null = null;
  try {
    session = await getAuth().api.getSession({ headers: request.headers });
  } catch {
    return jsonResponse({ error: "Unauthorized", code: "AUTH_REQUIRED" }, 401);
  }

  if (!session?.user?.id) {
    return jsonResponse({ error: "Unauthorized", code: "AUTH_REQUIRED" }, 401);
  }

  const db = getMongoDb();
  const userId = new ObjectId(session.user.id);

  const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ _id: userId });
  if (!user) {
    return jsonResponse({ error: "User not found", code: "USER_NOT_FOUND" }, 404);
  }

  const deletedAt = (user as { deletedAt?: Date }).deletedAt;
  if (!deletedAt) {
    return jsonResponse({ error: "Account is not deleted", code: "NOT_DELETED" }, 400);
  }

  const now = new Date();
  await db.collection(AUTH_COLLECTIONS.users).updateOne(
    { _id: userId },
    { $set: { updatedAt: now }, $unset: { deletedAt: "" } },
  );

  const auditRepo = new AuditLogRepository(db);
  await auditRepo.log(
    createAuditEntry({
      organizationId: null,
      actor: { userId, type: "user" },
      action: "user.restore",
      resourceType: "user",
      resourceId: userId,
      before: { deletedAt },
      after: { deletedAt: null },
      headers: request.headers,
    }),
  );

  return jsonResponse({
    ok: true,
    message: "Account has been restored. You can continue using the app.",
  });
}
