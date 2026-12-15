import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import { requireAuth, resolveTenantContext } from "../../../../../../../lib/middleware";
import { DecisionCommentService } from "../../../../../../../lib/features/benchmarks/workflows/runs/decision-comments";
import { commentErrorResponse, json, requireCommentWrite } from "../../../../../../../lib/features/benchmarks/workflows/runs/decision-comments-http";

export const prerender = false;

async function setup({ params, request }: APIContext) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const denied = await requireCommentWrite(db, session.user.id, orgId);
  if (denied) return denied;
  const { benchmarkId, commentId } = params;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId) || !commentId || !ObjectId.isValid(commentId)) {
    return json({ error: "Invalid ID", code: "VALIDATION_ERROR" }, 400);
  }
  return {
    service: new DecisionCommentService(db, orgId),
    benchmarkId: new ObjectId(benchmarkId),
    commentId: new ObjectId(commentId),
    ctx: { actorId: new ObjectId(session.user.id), headers: request.headers },
  };
}

/** Body: { body, mentions? } to edit (author only), or { resolved: boolean } to resolve or reopen a thread. */
export async function PATCH(context: APIContext): Promise<Response> {
  const s = await setup(context);
  if (s instanceof Response) return s;
  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  try {
    if (typeof body.resolved === "boolean") {
      await s.service.setResolved(s.benchmarkId, s.commentId, body.resolved, s.ctx);
    } else {
      await s.service.edit(s.benchmarkId, s.commentId, { body: body.body, mentions: body.mentions }, s.ctx);
    }
    return json({ ok: true });
  } catch (err) {
    return commentErrorResponse(err);
  }
}

/** Deletes the author's own comment, leaving a placeholder so replies keep their context. */
export async function DELETE(context: APIContext): Promise<Response> {
  const s = await setup(context);
  if (s instanceof Response) return s;
  try {
    await s.service.remove(s.benchmarkId, s.commentId, s.ctx);
    return json({ ok: true });
  } catch (err) {
    return commentErrorResponse(err);
  }
}
