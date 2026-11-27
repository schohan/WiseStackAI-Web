import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import {
  ProviderConnectionConflictError,
  ProviderConnectionNotFoundError,
  ProviderConnectionValidationError,
} from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.schema";
import {
  patchFromRequestBody,
  ProviderConnectionService,
} from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection.service";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorResponse(err: unknown): Response {
  if (err instanceof ProviderConnectionValidationError) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  }
  if (err instanceof ProviderConnectionNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (err instanceof ProviderConnectionConflictError) {
    return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
  }
  console.error("[provider-connections]", err);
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
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  try {
    const connection = await new ProviderConnectionService(auth.db).update(
      params.connectionId ?? "",
      patchFromRequestBody(body),
      { headers: auth.headers, actorId: auth.actorId },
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
