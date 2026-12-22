import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import {
  cancelQuickCompareJobForAdmin,
  getQuickCompareJobDetailForAdmin,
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

  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing jobId" }, 400);

  try {
    const detail = await getQuickCompareJobDetailForAdmin(db, jobId);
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

  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing jobId" }, 400);

  const url = new URL(request.url);
  if (url.searchParams.get("action") !== "cancel") {
    return jsonResponse({ error: "Unsupported action" }, 400);
  }

  try {
    const detail = await getQuickCompareJobDetailForAdmin(db, jobId);
    // Cancel the worker's job for this record; with none, there is nothing to cancel.
    const executionJobId = (detail?.job as { jobId?: string } | null | undefined)?.jobId ?? jobId;
    const result = await cancelQuickCompareJobForAdmin(db, executionJobId);
    return jsonResponse(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cancel failed";
    return jsonResponse({ error: message }, 502);
  }
}
