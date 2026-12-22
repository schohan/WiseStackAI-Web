import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { RegistryRefreshValidationError } from "../../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.schema";
import {
  PlatformJobConflictError,
  PlatformJobNotFoundError,
  PlatformJobValidationError,
} from "../../../../lib/modules/platform-jobs/platform-job.schema";
import { PlatformJobService } from "../../../../lib/modules/platform-jobs/platform-job.service";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function platformJobErrorResponse(err: unknown): Response {
  if (err instanceof PlatformJobValidationError || err instanceof RegistryRefreshValidationError) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  }
  if (err instanceof PlatformJobNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (err instanceof PlatformJobConflictError) {
    return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
  }
  logger.error({ err }, "[admin-jobs] request failed");
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

export async function authorizeJobs(request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  return { db, actorId: new ObjectId(session.user.id), headers: request.headers };
}

export async function GET({ request }: APIContext): Promise<Response> {
  const auth = await authorizeJobs(request);
  if (auth instanceof Response) return auth;
  try {
    const jobs = await new PlatformJobService(auth.db).list();
    return jsonResponse({ jobs });
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}

export async function POST({ request }: APIContext): Promise<Response> {
  const auth = await authorizeJobs(request);
  if (auth instanceof Response) return auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  try {
    const job = await new PlatformJobService(auth.db).create(body, {
      headers: auth.headers,
      actorId: auth.actorId,
    });
    return jsonResponse({ job }, 201);
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}
