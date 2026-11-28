import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import { EvaluationChampionReviewError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-governance.schema";
import { EvaluationRepository } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.repository";
import { toCustomerEvaluation } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Whether the current user may review the pending decision.
 * Returns { pending, canReview, isProposer } so the UI can show the right controls.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const readCheck = await requirePermission(db, session.user.id, orgId, "evaluation.read");
  if (readCheck instanceof Response) return readCheck;

  const { evaluationId } = params;
  if (!evaluationId || !ObjectId.isValid(evaluationId)) {
    return jsonResponse({ error: "Invalid evaluation ID", code: "VALIDATION_ERROR" }, 400);
  }

  const evaluation = await new EvaluationRepository(db, orgId).findById(new ObjectId(evaluationId));
  if (!evaluation) {
    return jsonResponse({ error: "Evaluation not found", code: "NOT_FOUND" }, 404);
  }

  const proposal = evaluation.championProposal;
  const pending = proposal?.status === "proposed";
  const isProposer = Boolean(proposal?.proposedBy?.equals(new ObjectId(session.user.id)));
  const approveCheck = pending
    ? await requirePermission(db, session.user.id, orgId, "evaluation.approve")
    : null;
  const canApprove = approveCheck !== null && !(approveCheck instanceof Response);

  return jsonResponse({ pending, isProposer, canReview: pending && canApprove && !isProposer });
}

/** Approve or reject the pending model decision. Body: { decision: "approve" | "reject", note?: string } */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "evaluation.approve");
  if (permCheck instanceof Response) return permCheck;

  const { evaluationId } = params;
  if (!evaluationId || !ObjectId.isValid(evaluationId)) {
    return jsonResponse({ error: "Invalid evaluation ID", code: "VALIDATION_ERROR" }, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const decision = body.decision;
  if (decision !== "approve" && decision !== "reject") {
    return jsonResponse(
      { error: 'decision must be "approve" or "reject"', code: "VALIDATION_ERROR" },
      400,
    );
  }
  const note =
    typeof body.note === "string" && body.note.trim().length > 0
      ? body.note.trim().slice(0, 2000)
      : undefined;
  if (decision === "reject" && !note) {
    return jsonResponse(
      { error: "Add a note explaining why the decision was rejected", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const result = await service.reviewChampion(
      new ObjectId(evaluationId),
      { decision, note },
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
    );
    return jsonResponse({ ...result, evaluation: toCustomerEvaluation(result.evaluation) });
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof EvaluationChampionReviewError) {
      return jsonResponse(
        { error: err.message, code: err.code },
        err.code === "SELF_APPROVAL" ? 403 : 409,
      );
    }
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
