import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkRecommendationReviewError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-governance.schema";
import { BenchmarkRepository } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.repository";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";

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

  const readCheck = await requirePermission(db, session.user.id, orgId, "benchmark.read");
  if (readCheck instanceof Response) return readCheck;

  const { benchmarkId } = params;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId)) {
    return jsonResponse({ error: "Invalid benchmark ID", code: "VALIDATION_ERROR" }, 400);
  }

  const benchmark = await new BenchmarkRepository(db, orgId).findById(new ObjectId(benchmarkId));
  if (!benchmark) {
    return jsonResponse({ error: "Benchmark not found", code: "NOT_FOUND" }, 404);
  }

  const proposal = benchmark.recommendation;
  const pending = proposal?.status === "proposed";
  const isProposer = Boolean(proposal?.proposedBy?.equals(new ObjectId(session.user.id)));
  const approveCheck = pending
    ? await requirePermission(db, session.user.id, orgId, "benchmark.approve")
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

  const permCheck = await requirePermission(db, session.user.id, orgId, "benchmark.approve");
  if (permCheck instanceof Response) return permCheck;

  const { benchmarkId } = params;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId)) {
    return jsonResponse({ error: "Invalid benchmark ID", code: "VALIDATION_ERROR" }, 400);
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
    const service = new BenchmarkService(db, orgId);
    const result = await service.reviewRecommendation(
      new ObjectId(benchmarkId),
      { decision, note },
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
    );
    return jsonResponse({ ...result, benchmark: toCustomerBenchmark(result.benchmark) });
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof BenchmarkRecommendationReviewError) {
      return jsonResponse(
        { error: err.message, code: err.code },
        err.code === "SELF_APPROVAL" ? 403 : 409,
      );
    }
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
