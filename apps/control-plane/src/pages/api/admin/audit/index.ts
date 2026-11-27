import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { lookupUserEmailsById } from "../../../../lib/modules/audit/audit-actor";
import { AuditLogRepository } from "../../../../lib/modules/audit/audit.repository";
import type { AuditAction } from "../../../../lib/modules/audit/audit.schema";
import { EVALUATIONS_COLLECTION } from "../../../../lib/features/evaluations/workflows/runs/evaluation.schema";

export const prerender = false;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const url = new URL(request.url);
  const organizationIdParam = url.searchParams.get("organizationId");
  const organizationId =
    organizationIdParam && ObjectId.isValid(organizationIdParam)
      ? new ObjectId(organizationIdParam)
      : undefined;

  const from = parseDate(url.searchParams.get("from") ?? undefined);
  const to = parseDate(url.searchParams.get("to") ?? undefined);
  const actionParam = url.searchParams.get("action");
  const action = actionParam ? (actionParam as AuditAction) : undefined;
  const limit = Math.min(
    Math.max(1, parseInt(url.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
    MAX_LIMIT,
  );
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);

  const repo = new AuditLogRepository(db);
  const { entries, total } = await repo.findForAdmin({
    organizationId,
    from,
    to,
    action,
    limit,
    offset,
  });

  const emailsByUserId = await lookupUserEmailsById(
    db,
    entries.map((entry) => entry.actor.userId),
  );
  const evaluationStatusById = await loadEvaluationStatuses(db, entries);

  const serialized = entries.map((e) => {
    const userId = e.actor.userId?.toString() ?? null;
    const resourceId = e.resourceId?.toString() ?? null;
    const isEvaluation =
      e.resourceType === "evaluation" || e.resourceType === "evaluation_run";
    return {
      _id: e._id.toString(),
      organizationId: e.organizationId?.toString() ?? null,
      actor: {
        userId,
        type: e.actor.type,
        email: userId ? (emailsByUserId.get(userId) ?? null) : null,
      },
      action: e.action,
      resourceType: e.resourceType,
      resourceId,
      resourceStatus: resourceId ? (evaluationStatusById.get(resourceId) ?? null) : null,
      resourceHref:
        isEvaluation && resourceId ? `/app/admin/ops?run=${encodeURIComponent(resourceId)}` : null,
      before: e.before,
      after: e.after,
      timestamp: e.timestamp.toISOString(),
    };
  });

  return jsonResponse({ entries: serialized, total });
}

async function loadEvaluationStatuses(
  db: ReturnType<typeof getMongoDb>,
  entries: { resourceType: string; resourceId: { toString(): string } | null }[],
): Promise<Map<string, string>> {
  const ids = [
    ...new Set(
      entries
        .filter(
          (entry) =>
            (entry.resourceType === "evaluation" || entry.resourceType === "evaluation_run") &&
            entry.resourceId &&
            ObjectId.isValid(entry.resourceId.toString()),
        )
        .map((entry) => entry.resourceId!.toString()),
    ),
  ];
  if (ids.length === 0) return new Map();
  const docs = await db
    .collection(EVALUATIONS_COLLECTION)
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
    .project({ status: 1 })
    .toArray();
  return new Map(docs.map((doc) => [doc._id.toString(), String(doc.status)]));
}
