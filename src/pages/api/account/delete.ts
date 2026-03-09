import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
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
 * POST /api/account/delete
 * Soft-delete the current user's account (UC-1.11).
 * Sets user.deletedAt, revokes all sessions. No hard delete; data retained for audit.
 */
export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const userId = new ObjectId(session.user.id);

  const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ _id: userId });
  if (!user) {
    return jsonResponse({ error: "User not found", code: "USER_NOT_FOUND" }, 404);
  }
  if ((user as { deletedAt?: Date }).deletedAt) {
    return jsonResponse({ error: "Account already deleted", code: "ALREADY_DELETED" }, 400);
  }

  const now = new Date();

  await db.collection(AUTH_COLLECTIONS.users).updateOne(
    { _id: userId },
    { $set: { deletedAt: now, updatedAt: now } },
  );

  const sessionsResult = await db
    .collection(AUTH_COLLECTIONS.sessions)
    .deleteMany({ userId: userId });
  const deletedSessions = sessionsResult.deletedCount ?? 0;

  const auditRepo = new AuditLogRepository(db);
  await auditRepo.log(
    createAuditEntry({
      organizationId: null,
      actor: { userId, type: "user" },
      action: "user.delete",
      resourceType: "user",
      resourceId: userId,
      before: { email: user.email, deletedAt: null },
      after: { deletedAt: now, sessionsRevoked: deletedSessions },
      headers: request.headers,
    }),
  );

  return jsonResponse({
    ok: true,
    message: "Account has been deleted. All sessions have been revoked.",
  });
}
