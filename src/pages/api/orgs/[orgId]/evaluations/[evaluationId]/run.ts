import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BillingRepository } from "../../../../../../lib/modules/billing/billing.repository";
import { InsufficientCreditsError } from "../../../../../../lib/modules/billing/billing.schema";
import { EvaluationService } from "../../../../../../lib/modules/evaluations/evaluation.service";
import {
  EvaluationNotFoundError,
  EvaluationInvalidStateError,
} from "../../../../../../lib/modules/evaluations/evaluation.schema";

const LOW_BALANCE_WARNING_THRESHOLD = 10;

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({
  params,
  request,
}: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "evaluation.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const evalId = params.evaluationId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.runEvaluation(
      new ObjectId(evalId),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    const payload: Record<string, unknown> = { ...evaluation };

    const billingRepo = new BillingRepository(db, orgId);
    const balanceAfterRun = await billingRepo.getBalance();
    if (balanceAfterRun < LOW_BALANCE_WARNING_THRESHOLD) {
      payload.lowBalanceWarning = true;
      payload.balanceAfterRun = balanceAfterRun;
    }

    return jsonResponse(payload);
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof EvaluationInvalidStateError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_STATE" },
        409,
      );
    }
    if (err instanceof InsufficientCreditsError) {
      return jsonResponse(
        {
          error: err.message,
          code: "INSUFFICIENT_CREDITS",
          balance: err.balance,
          required: err.required,
        },
        402,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
