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
import {
  describeReplacedApprovals,
  findApprovalsToReplace,
} from "../../../../../../lib/features/benchmarks/workflows/runs/approval-supersede";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import {
  getApprovalSettings,
  settingsAllowApprover,
} from "../../../../../../lib/features/benchmarks/workflows/runs/approval-settings";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * What the current user may do with the decision, so the UI shows the right controls:
 * { pending, replaces, status, isProposer, canReview, canResubmit, canWithdraw }. `replaces` lists the
 * approvals in the same project and scenario that approving would replace.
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
  const userId = new ObjectId(session.user.id);
  const pending = proposal?.status === "proposed";
  const isProposer = Boolean(proposal?.proposedBy?.equals(userId));
  const settings = await getApprovalSettings(db, orgId);
  const approveCheck = pending
    ? await requirePermission(db, session.user.id, orgId, "benchmark.approve")
    : null;
  const canApprove =
    approveCheck !== null && !(approveCheck instanceof Response) && settingsAllowApprover(settings, userId);
  const open = proposal?.status === "proposed" || proposal?.status === "changes_requested";

  // What approving would replace: the current approval for the same project and scenario.
  const replaces = pending ? describeReplacedApprovals(await findApprovalsToReplace(db, orgId, benchmark)) : [];

  return jsonResponse({
    pending,
    replaces,
    status: proposal?.status ?? null,
    isProposer,
    canReview: pending && canApprove && (!isProposer || settings.allowSelfApproval),
    canResubmit: isProposer && proposal?.status === "changes_requested",
    canWithdraw: isProposer && open,
  });
}

/**
 * Review the pending model decision.
 * Body: { decision: "approve" | "reject" | "request_changes", note?: string } (note required unless approving).
 */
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
  if (decision !== "approve" && decision !== "reject" && decision !== "request_changes") {
    return jsonResponse(
      { error: 'decision must be "approve", "reject" or "request_changes"', code: "VALIDATION_ERROR" },
      400,
    );
  }
  const note =
    typeof body.note === "string" && body.note.trim().length > 0
      ? body.note.trim().slice(0, 2000)
      : undefined;
  if (decision !== "approve" && !note) {
    return jsonResponse(
      {
        error: decision === "reject"
          ? "Add a note explaining why the decision was rejected"
          : "Add a note saying what should change",
        code: "VALIDATION_ERROR",
      },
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
        err.code === "SELF_APPROVAL" || err.code === "NOT_APPROVER" ? 403 : 409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
