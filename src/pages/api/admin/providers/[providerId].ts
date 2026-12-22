import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { ModelRegistryService } from "../../../../lib/features/model-registry/workflows/catalog/model-registry.service";
import {
  ProviderNotFoundError,
  type UpdateProviderInput,
} from "../../../../lib/features/model-registry/workflows/catalog/model-registry.schema";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { providerId } = params;
  if (!providerId || !ObjectId.isValid(providerId)) {
    return jsonResponse(
      { error: "Valid provider ID is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const input: UpdateProviderInput = {};
  if (typeof body.name === "string") input.name = body.name;
  if (body.website === null || typeof body.website === "string") {
    input.website = body.website as string | null;
  }
  if (Array.isArray(body.regions)) {
    input.regions = body.regions.filter((x): x is string => typeof x === "string");
  }
  if (Array.isArray(body.dataProcessingLocations)) {
    input.dataProcessingLocations = body.dataProcessingLocations.filter(
      (x): x is string => typeof x === "string",
    );
  }
  if (Array.isArray(body.complianceCertifications)) {
    input.complianceCertifications = body.complianceCertifications.filter(
      (x): x is string => typeof x === "string",
    );
  }
  if (body.termsUrl === null || typeof body.termsUrl === "string") {
    input.termsUrl = body.termsUrl as string | null;
  }

  try {
    const service = new ModelRegistryService(db);
    const provider = await service.updateProvider(providerId, input, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({ provider });
  } catch (err) {
    if (err instanceof ProviderNotFoundError) {
      return jsonResponse({ error: err.message, code: "PROVIDER_NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
