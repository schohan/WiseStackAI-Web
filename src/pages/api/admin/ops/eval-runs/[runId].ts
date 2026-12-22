import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { InsufficientCreditsError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { BenchmarkInvalidStateError } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import {
  cancelEvalRunForAdmin,
  getEvalRunDetailForAdmin,
  rerunEvalRunForAdmin,
} from "../../../../../lib/modules/admin/ops.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request, params }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const runId = params.runId;
  if (!runId) return jsonResponse({ error: "Missing runId" }, 400);

  try {
    const detail = await getEvalRunDetailForAdmin(db, runId);
    if (!detail) return jsonResponse({ error: "Not found" }, 404);
    return jsonResponse(detail);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function POST({ request, params }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const runId = params.runId;
  if (!runId) return jsonResponse({ error: "Missing runId" }, 400);

  const url = new URL(request.url);
  const action = url.searchParams.get("action");
  if (action !== "cancel" && action !== "rerun") {
    return jsonResponse({ error: "Unsupported action" }, 400);
  }

  try {
    if (action === "rerun") {
      const result = await rerunEvalRunForAdmin(db, runId, session.user.id, request.headers);
      return jsonResponse(result, 202);
    }
    const result = await cancelEvalRunForAdmin(db, runId);
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return jsonResponse({ error: err.message, code: "INSUFFICIENT_CREDITS" }, 402);
    }
    if (err instanceof BenchmarkInvalidStateError) {
      return jsonResponse({ error: err.message, code: "INVALID_STATE" }, 409);
    }
    const message = err instanceof Error ? err.message : "Request failed";
    return jsonResponse({ error: message }, action === "rerun" ? 400 : 502);
  }
}
