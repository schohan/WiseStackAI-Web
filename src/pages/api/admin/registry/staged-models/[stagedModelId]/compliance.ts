import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../../lib/middleware";
import { ModelRegistryService } from "../../../../../../lib/features/model-registry/workflows/catalog/model-registry.service";
import {
  ModelNotFoundError,
  type ModelCompliance,
} from "../../../../../../lib/features/model-registry/workflows/catalog/model-registry.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseCompliance(body: Record<string, unknown>): ModelCompliance | null {
  const compliance = body.compliance;
  if (!compliance || typeof compliance !== "object" || Array.isArray(compliance)) {
    return null;
  }
  const c = compliance as Record<string, unknown>;
  const dataResidency = Array.isArray(c.dataResidency)
    ? c.dataResidency.filter((x): x is string => typeof x === "string")
    : [];
  return {
    hipaa: Boolean(c.hipaa),
    gdpr: Boolean(c.gdpr),
    soc2: Boolean(c.soc2),
    dataResidency,
  };
}

export async function PATCH({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { stagedModelId } = params;
  if (!stagedModelId || !ObjectId.isValid(stagedModelId)) {
    return jsonResponse(
      { error: "Valid staged model ID is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const compliance = parseCompliance(body);
  if (!compliance) {
    return jsonResponse(
      { error: "compliance object is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ModelRegistryService(db);
    const model = await service.updateStagedModelCompliance(stagedModelId, compliance, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({ model });
  } catch (err) {
    if (err instanceof ModelNotFoundError) {
      return jsonResponse({ error: err.message, code: "MODEL_NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
