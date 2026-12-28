import { modelRefusal } from "../../../../../../lib/modules/model-access/model-refusal";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BillingRepository } from "../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { creditLevel } from "../../../../../../lib/features/billing/workflows/accounts/credit-level";
import { InsufficientCreditsError } from "../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { JobConflictError } from "../../../../../../lib/modules/job-queue/job-queue.schema";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { benchmarkTrace } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-trace";
import {
  BenchmarkNotFoundError,
  BenchmarkInvalidStateError,
} from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { benchmarkRunClientError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-run-error";
import { logger } from "../../../../../../lib/shared/logger";


export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function serializeBenchmark(doc: Record<string, unknown>) {
  return JSON.parse(
    JSON.stringify(toCustomerBenchmark(doc), (_key, value) => {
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
    "benchmark.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const evalId = params.benchmarkId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid benchmark ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const trace = benchmarkTrace("api.POST.run", {
    orgId: orgId.toString(),
    benchmarkId: evalId,
  });
  trace.info("benchmark run API invoked");

  try {
    const service = new BenchmarkService(db, orgId);
    const benchmark = await service.runBenchmark(
      new ObjectId(evalId),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    const payload: Record<string, unknown> = {
      ...serializeBenchmark(benchmark as unknown as Record<string, unknown>),
      runId: benchmark._id.toString(),
    };

    const billingRepo = new BillingRepository(db, orgId);
    const account = await billingRepo.findByOrg();
    const balanceAfterRun = account?.creditBalance ?? 0;
    if (creditLevel(balanceAfterRun, account?.plan ?? "free") !== "ok") {
      payload.lowBalanceWarning = true;
      payload.balanceAfterRun = balanceAfterRun;
    }

    trace.info({ status: benchmark.status }, "benchmark run accepted");
    return jsonResponse(payload, 202);
  } catch (err) {
    const refusal = modelRefusal(err);
    if (refusal) return jsonResponse(refusal, 400);
    if (err instanceof BenchmarkNotFoundError) {
      trace.warn({ err: err.message }, "benchmark not found");
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof BenchmarkInvalidStateError) {
      trace.warn({ err: err.message }, "invalid benchmark state");
      return jsonResponse(
        { error: err.message, code: "INVALID_STATE" },
        409,
      );
    }
    if (err instanceof JobConflictError) {
      trace.warn({ err: err.message }, "benchmark already queued");
      return jsonResponse({ error: "This benchmark is already running.", code: "INVALID_STATE" }, 409);
    }
    if (err instanceof InsufficientCreditsError) {
      trace.warn({ balance: err.balance, required: err.required }, "insufficient credits");
      const clientError = benchmarkRunClientError(err);
      return jsonResponse(clientError.body, clientError.status);
    }

    trace.error(
      {
        err: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      },
      "benchmark run failed",
    );
    logger.error(
      { err, orgId: orgId.toString(), benchmarkId: evalId },
      "unhandled benchmark run error",
    );

    const clientError = benchmarkRunClientError(err);
    return jsonResponse(clientError.body, clientError.status);
  }
}
