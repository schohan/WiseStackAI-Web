import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { withLatestSourceSyncAttempts } from "../../../../lib/features/model-ingestion/workflows/source-management/provider-connection-health";
import {
  ProviderConnectionConflictError,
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
  if (err instanceof ProviderConnectionValidationError) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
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

export async function GET({ request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  try {
    const connections = await new ProviderConnectionService(auth.db).list();
    return jsonResponse({ connections: await withLatestSourceSyncAttempts(auth.db, connections) });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST({ request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  try {
    const connection = await new ProviderConnectionService(auth.db).create(
      {
        name: typeof body.name === "string" ? body.name : "",
        slug: typeof body.slug === "string" ? body.slug : "",
        description: typeof body.description === "string" ? body.description : "",
        adapter: body.adapter as never,
        ...patchFromRequestBody(body),
      },
      { headers: auth.headers, actorId: auth.actorId },
    );
    return jsonResponse({ connection }, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
