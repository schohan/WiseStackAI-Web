import type { Db, ObjectId } from "mongodb";
import { requirePermission } from "../../../../middleware";
import { DecisionCommentError } from "./decision-comments";

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Writing a comment needs `benchmark.run` (proposers) or `benchmark.approve` (approvers). */
export async function requireCommentWrite(db: Db, userId: string, orgId: ObjectId): Promise<Response | null> {
  const run = await requirePermission(db, userId, orgId, "benchmark.run");
  if (!(run instanceof Response)) return null;
  const approve = await requirePermission(db, userId, orgId, "benchmark.approve");
  return approve instanceof Response ? approve : null;
}

export function commentErrorResponse(err: unknown): Response {
  if (err instanceof DecisionCommentError) {
    return json({ error: err.message, code: err.code }, err.code === "NOT_FOUND" ? 404 : err.code === "FORBIDDEN" ? 403 : 400);
  }
  return json({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}
