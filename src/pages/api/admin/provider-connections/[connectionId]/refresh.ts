import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import {
  ProviderConnectionNotFoundError,
  ProviderConnectionValidationError,
} from "../../../../../lib/modules/provider-connections/provider-connection.schema";
import { ProviderConnectionService } from "../../../../../lib/modules/provider-connections/provider-connection.service";
import { RegistryRefreshJobConflictError } from "../../../../../lib/modules/registry-refresh/registry-refresh.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  try {
    const job = await new ProviderConnectionService(db).refresh(params.connectionId ?? "", {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({
      job: {
        id: job._id.toString(),
        status: job.status,
        sources: job.sources,
      },
    });
  } catch (err) {
    if (err instanceof ProviderConnectionValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    if (err instanceof ProviderConnectionNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof RegistryRefreshJobConflictError) {
      return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
    }
    console.error("[provider-connections] refresh", err);
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
