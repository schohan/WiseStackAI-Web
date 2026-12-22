import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { RegistryRefreshService } from "../../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.service";
import { RegistryRefreshJobConflictError, RegistryRefreshValidationError } from "../../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.schema";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { parseAdminDateBound } from "../../../../../lib/admin/admin-date-range";
import { listRegistryRefreshJobsForAdmin } from "../../../../../lib/modules/admin/ops.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? undefined;
  const createdFrom = parseAdminDateBound(url.searchParams.get("createdFrom"), "start");
  const createdTo = parseAdminDateBound(url.searchParams.get("createdTo"), "end");
  const limit = Math.min(
    Math.max(1, parseInt(url.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
    MAX_LIMIT,
  );
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);

  try {
    const { jobs, total } = await listRegistryRefreshJobsForAdmin(db, {
      limit,
      offset,
      status,
      createdFrom,
      createdTo,
      sourceId: url.searchParams.get("sourceId") ?? undefined,
    });
    return jsonResponse({ jobs, total });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const body = await request.json().catch(() => null);
  const sourceId = body?.sourceId;
  if (typeof sourceId !== "string" || !ObjectId.isValid(sourceId)) {
    return jsonResponse({ error: "Choose a valid catalog source", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const job = await new RegistryRefreshService(db).triggerJob(
      { providerConnectionId: new ObjectId(sourceId), trigger: "manual" },
      { actorId: new ObjectId(session.user.id), headers: request.headers },
    );
    return jsonResponse({ runId: job._id.toString() }, 201);
  } catch (err) {
    if (err instanceof RegistryRefreshValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    if (err instanceof RegistryRefreshJobConflictError) {
      return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
