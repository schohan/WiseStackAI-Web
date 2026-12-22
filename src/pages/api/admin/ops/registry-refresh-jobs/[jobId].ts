import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { getRegistryRefreshJobDetailForAdmin } from "../../../../../lib/modules/admin/ops.service";
import { RegistryRefreshOutcomeRepository } from "../../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.repository";
import type { RegistryRefreshOutcomeKind } from "../../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh-outcome.schema";
import { RegistryRefreshService } from "../../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.service";
import { RegistryRefreshJobNotFoundError } from "../../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.schema";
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

  const url = new URL(request.url);
  if (url.searchParams.get("list") === "outcomes") {
    if (!ObjectId.isValid(jobId)) return jsonResponse({ error: "Not found" }, 404);
    const outcomeParam = url.searchParams.get("outcome");
    const outcome =
      outcomeParam === "created" ||
      outcomeParam === "updated" ||
      outcomeParam === "skipped" ||
      outcomeParam === "error"
        ? (outcomeParam as RegistryRefreshOutcomeKind)
        : undefined;
    const limit = Math.min(
      Math.max(1, parseInt(url.searchParams.get("limit") ?? "20", 10) || 20),
      100,
    );
    const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);
    try {
      const result = await new RegistryRefreshOutcomeRepository(db).listForJob(new ObjectId(jobId), {
        outcome,
        limit,
        offset,
      });
      return jsonResponse(result);
    } catch (err) {
      logger.error({ err }, "request failed");
      return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
    }
  }

  try {
    const detail = await getRegistryRefreshJobDetailForAdmin(db, jobId);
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
    const service = new RegistryRefreshService(db);
    const result = await service.cancelJob(jobId, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof RegistryRefreshJobNotFoundError) {
      return jsonResponse({ error: err.message }, 404);
    }
    const message = err instanceof Error ? err.message : "Cancel failed";
    return jsonResponse({ error: message }, 502);
  }
}
