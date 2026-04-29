import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { ModelRegistryService } from "../../../../lib/modules/model-registry/model-registry.service";
import {
  type CreateModelInput,
  ProviderNotFoundError,
} from "../../../../lib/modules/model-registry/model-registry.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const { providerId, identifier, displayName, capabilities, contextWindow,
    pricing, pricingByModality, benchmarks, latency, deploymentOptions, compliance,
    modelCategory, supportsLlmText, supportsTextToImage, supportsImageEditing,
    supportsTextToSpeech, supportsTextToVideo, supportsImageToVideo,
    artificialAnalysis, status, dataQuality, releasedAt } = body;

  if (!providerId || typeof providerId !== "string") {
    return jsonResponse({ error: "providerId is required", code: "VALIDATION_ERROR" }, 400);
  }
  if (!ObjectId.isValid(providerId as string)) {
    return jsonResponse({ error: "providerId must be a valid ObjectId", code: "VALIDATION_ERROR" }, 400);
  }
  if (!identifier || typeof identifier !== "string") {
    return jsonResponse({ error: "identifier is required", code: "VALIDATION_ERROR" }, 400);
  }
  if (!displayName || typeof displayName !== "string") {
    return jsonResponse({ error: "displayName is required", code: "VALIDATION_ERROR" }, 400);
  }
  if (!Array.isArray(capabilities) || capabilities.length === 0) {
    return jsonResponse({ error: "capabilities must be a non-empty array", code: "VALIDATION_ERROR" }, 400);
  }
  if (typeof contextWindow !== "number" || contextWindow <= 0) {
    return jsonResponse({ error: "contextWindow must be a positive number", code: "VALIDATION_ERROR" }, 400);
  }
  if (!pricing || typeof pricing !== "object") {
    return jsonResponse({ error: "pricing is required", code: "VALIDATION_ERROR" }, 400);
  }
  if (!compliance || typeof compliance !== "object") {
    return jsonResponse({ error: "compliance is required", code: "VALIDATION_ERROR" }, 400);
  }

  const input: CreateModelInput = {
    providerId: providerId as string,
    identifier: (identifier as string).trim(),
    displayName: (displayName as string).trim(),
    capabilities: capabilities as string[],
    contextWindow: contextWindow as number,
    pricing: pricing as CreateModelInput["pricing"],
    pricingByModality: pricingByModality as CreateModelInput["pricingByModality"],
    benchmarks: (benchmarks ?? {}) as CreateModelInput["benchmarks"],
    latency: latency as CreateModelInput["latency"],
    deploymentOptions: (deploymentOptions ?? []) as string[],
    compliance: compliance as CreateModelInput["compliance"],
    modelCategory: modelCategory as string | undefined,
    supportsLlmText: supportsLlmText as boolean | undefined,
    supportsTextToImage: supportsTextToImage as boolean | undefined,
    supportsImageEditing: supportsImageEditing as boolean | undefined,
    supportsTextToSpeech: supportsTextToSpeech as boolean | undefined,
    supportsTextToVideo: supportsTextToVideo as boolean | undefined,
    supportsImageToVideo: supportsImageToVideo as boolean | undefined,
    artificialAnalysis: artificialAnalysis as CreateModelInput["artificialAnalysis"],
    status: status as CreateModelInput["status"],
    dataQuality: dataQuality as CreateModelInput["dataQuality"],
    releasedAt: releasedAt as string | undefined,
  };

  try {
    const service = new ModelRegistryService(db);
    const model = await service.createModel(input, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({ model }, 201);
  } catch (err) {
    if (err instanceof ProviderNotFoundError) {
      return jsonResponse({ error: err.message, code: "PROVIDER_NOT_FOUND" }, 404);
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
