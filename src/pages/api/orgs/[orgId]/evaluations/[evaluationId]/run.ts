import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BillingRepository } from "../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { InsufficientCreditsError } from "../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { EvaluationBackendError } from "../../../../../../lib/modules/evaluation-backend-client";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { evaluationTrace } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-trace";
import {
  EvaluationNotFoundError,
  EvaluationInvalidStateError,
} from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import { logger } from "../../../../../../lib/shared/logger";

const LOW_BALANCE_WARNING_THRESHOLD = 10;

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function serializeEvaluation(doc: Record<string, unknown>) {
  return JSON.parse(
    JSON.stringify(doc, (_key, value) => {
      if (value instanceof ObjectId) return value.toString();
      return value;
    }),
  );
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

  const trace = evaluationTrace("api.POST.run", {
    orgId: orgId.toString(),
    evaluationId: evalId,
  });
  trace.info("evaluation run API invoked");

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.runEvaluation(
      new ObjectId(evalId),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    const payload: Record<string, unknown> = {
      ...serializeEvaluation(evaluation as unknown as Record<string, unknown>),
      runId: evaluation._id.toString(),
    };

    const billingRepo = new BillingRepository(db, orgId);
    const balanceAfterRun = await billingRepo.getBalance();
    if (balanceAfterRun < LOW_BALANCE_WARNING_THRESHOLD) {
      payload.lowBalanceWarning = true;
      payload.balanceAfterRun = balanceAfterRun;
    }

    trace.info({ status: evaluation.status, runId: payload.runId }, "evaluation run accepted");
    return jsonResponse(payload, 202);
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      trace.warn({ err: err.message }, "evaluation not found");
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof EvaluationInvalidStateError) {
      trace.warn({ err: err.message }, "invalid evaluation state");
      return jsonResponse(
        { error: err.message, code: "INVALID_STATE" },
        409,
      );
    }
    if (err instanceof InsufficientCreditsError) {
      trace.warn(
        { balance: err.balance, required: err.required },
        "insufficient credits",
      );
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
    if (err instanceof EvaluationBackendError) {
      trace.error(
        {
          err: err.message,
          backendStatus: err.statusCode,
          code: err.code,
          issues: err.details,
        },
        "evaluation backend error",
      );
      return jsonResponse(
        {
          error: err.message,
          code: err.code ?? "EVALUATION_BACKEND_ERROR",
        },
        err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 503,
      );
    }

    trace.error(
      {
        err: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      },
      "evaluation run failed",
    );
    logger.error(
      { err, orgId: orgId.toString(), evaluationId: evalId },
      "unhandled evaluation run error",
    );

    const message =
      err instanceof Error ? err.message : "Internal server error";
    return jsonResponse(
      {
        error: message,
        code: "INTERNAL_ERROR",
      },
      500,
    );
  }
}
