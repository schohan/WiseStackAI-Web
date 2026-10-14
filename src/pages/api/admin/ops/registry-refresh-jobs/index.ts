import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { parseAdminDateBound } from "../../../../../lib/admin/admin-date-range";
import { listRegistryRefreshJobsForAdmin } from "../../../../../lib/modules/admin/ops.service";
import { RegistryRefreshService } from "../../../../../lib/modules/registry-refresh/registry-refresh.service";
import {
  RegistryRefreshJobConflictError,
  RegistryRefreshValidationError,
  type RegistryRefreshSource,
} from "../../../../../lib/modules/registry-refresh/registry-refresh.schema";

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
    });
    return jsonResponse({ jobs, total });
  } catch {
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  let body: { sources?: string[]; connectionIds?: string[]; all?: boolean } = {};
  try {
    body = (await request.json()) as { sources?: string[]; connectionIds?: string[]; all?: boolean };
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const connectionIds = Array.isArray(body.connectionIds) ? body.connectionIds : [];
  if (connectionIds.some((id) => !ObjectId.isValid(id))) {
    return jsonResponse({ error: "A provider source id is invalid", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new RegistryRefreshService(db);
    const job = await service.triggerJob(
      {
        sources: body.sources?.length ? (body.sources as RegistryRefreshSource[]) : undefined,
        providerConnectionIds: connectionIds.length
          ? connectionIds.map((id) => new ObjectId(id))
          : undefined,
        allSources: body.all === true,
        trigger: "manual",
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse({
      job: {
        _id: job._id.toString(),
        status: job.status,
        sources: job.sources,
        trigger: job.trigger,
        createdAt: job.createdAt.toISOString(),
      },
    }, 201);
  } catch (err) {
    if (err instanceof RegistryRefreshValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    if (err instanceof RegistryRefreshJobConflictError) {
      return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
    }
    const message = err instanceof Error ? err.message : "Failed to start registry refresh";
    return jsonResponse({ error: message, code: "INTERNAL_ERROR" }, 500);
  }
}
