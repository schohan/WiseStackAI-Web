import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import {
  ProviderConnectionConflictError,
  ProviderConnectionNotFoundError,
  ProviderConnectionRevisionConflictError,
  ProviderConnectionValidationError,
} from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";
import {
  patchFromRequestBody,
  ProviderConnectionService,
} from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.service";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorResponse(err: unknown): Response {
  if (err instanceof ProviderConnectionRevisionConflictError) {
    return jsonResponse({ error: "This source changed. Test the connection again before activating.", code: "CONFLICT" }, 409);
  }
  if (err instanceof ProviderConnectionValidationError) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  }
  if (err instanceof ProviderConnectionNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (err instanceof ProviderConnectionConflictError) {
    return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
  }
  logger.error({ err }, "[provider-connections] request failed");
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

async function authorize(request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  return { db, actorId: new ObjectId(session.user.id), headers: request.headers };
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  try {
    const connection = await new ProviderConnectionService(auth.db).get(params.connectionId ?? "");
    return jsonResponse({ connection });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Expected an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  try {
    const patch = patchFromRequestBody(body);
    let expectedUpdatedAt: Date | undefined;
    if (body.expectedUpdatedAt !== undefined) {
      if (typeof body.expectedUpdatedAt !== "string" || patch.status !== "active" || Object.keys(patch).length !== 1) {
        throw new ProviderConnectionValidationError("Provide a source revision with a status-only activation.");
      }
      expectedUpdatedAt = new Date(body.expectedUpdatedAt);
      if (!Number.isFinite(expectedUpdatedAt.getTime()) || expectedUpdatedAt.toISOString() !== body.expectedUpdatedAt) {
        throw new ProviderConnectionValidationError("Invalid source revision. Test the connection again.");
      }
    }
    const connection = await new ProviderConnectionService(auth.db).update(
      params.connectionId ?? "",
      patch,
      { headers: auth.headers, actorId: auth.actorId },
      expectedUpdatedAt ? { expectedUpdatedAt, preserveCredentials: true } : undefined,
    );
    return jsonResponse({ connection });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE({ params, request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  try {
    await new ProviderConnectionService(auth.db).remove(params.connectionId ?? "", {
      headers: auth.headers,
      actorId: auth.actorId,
    });
    return jsonResponse({ deleted: true });
  } catch (err) {
    return errorResponse(err);
  }
}
