import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../../lib/middleware";
import { DecisionCommentService } from "../../../../../../../lib/features/benchmarks/workflows/runs/decision-comments";
import { commentErrorResponse, json, requireCommentWrite } from "../../../../../../../lib/features/benchmarks/workflows/runs/decision-comments-http";

export const prerender = false;

/** The decision's comments (oldest first), the unresolved thread count, and who can be mentioned. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const read = await requirePermission(db, session.user.id, orgId, "benchmark.read");
  if (read instanceof Response) return read;
  if (!params.benchmarkId || !ObjectId.isValid(params.benchmarkId)) {
    return json({ error: "Invalid decision ID", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    const service = new DecisionCommentService(db, orgId);
    const canWrite = (await requireCommentWrite(db, session.user.id, orgId)) === null;
    const result = await service.list(new ObjectId(params.benchmarkId));
    return json({
      ...result,
      canWrite,
      currentUserId: session.user.id,
      mentionable: canWrite ? await service.mentionable() : [],
    });
  } catch (err) {
    return commentErrorResponse(err);
  }
}

/** Body: { body, parentId?, mentions?: memberId[] }. */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const denied = await requireCommentWrite(db, session.user.id, orgId);
  if (denied) return denied;
  if (!params.benchmarkId || !ObjectId.isValid(params.benchmarkId)) {
    return json({ error: "Invalid decision ID", code: "VALIDATION_ERROR" }, 400);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  try {
    const doc = await new DecisionCommentService(db, orgId).post(
      new ObjectId(params.benchmarkId),
      { body: body.body, parentId: body.parentId, mentions: body.mentions },
      { actorId: new ObjectId(session.user.id), headers: request.headers },
    );
    return json({ id: doc._id.toString() }, 201);
  } catch (err) {
    return commentErrorResponse(err);
  }
}
