import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import {
  clearPlatformModel,
  listPlatformModelUseCases,
  PLATFORM_MODEL_USE_CASES,
  repickDefaultModel,
  searchEligibleModels,
  setPlatformModel,
} from "../../../../lib/modules/platform-models/platform-models";
import { ConfigValidationError } from "../../../../lib/modules/system-config/system-config.schema";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function authorize(request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  return { db, session };
}

export async function GET({ request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  const params = new URL(request.url).searchParams;
  const search = params.get("search") ?? "";
  const modality = PLATFORM_MODEL_USE_CASES.find((useCase) => useCase.id === params.get("useCase"))?.modality ?? "text";
  try {
    if (search.trim().length >= 2) {
      return jsonResponse({ models: await searchEligibleModels(auth.db, search, modality) });
    }
    const listing = await listPlatformModelUseCases(auth.db);
    return jsonResponse({ ...listing, models: [] });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function PUT({ request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const useCase = typeof body.useCase === "string" ? body.useCase.trim() : "";
  if (!useCase) {
    return jsonResponse({ error: "useCase is required", code: "VALIDATION_ERROR" }, 400);
  }
  const ctx = { headers: request.headers, actorId: new ObjectId(auth.session.user.id) };
  try {
    const resolved =
      body.action === "repickDefault"
        ? await repickDefaultModel(auth.db, useCase, ctx)
        : body.inferenceId === null
        ? await clearPlatformModel(auth.db, useCase, ctx)
        : await setPlatformModel(
            auth.db,
            useCase,
            typeof body.inferenceId === "string" ? body.inferenceId : "",
            ctx,
          );
    return jsonResponse({ model: resolved });
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
