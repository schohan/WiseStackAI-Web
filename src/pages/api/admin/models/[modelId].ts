import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { ModelRegistryService } from "../../../../lib/modules/model-registry/model-registry.service";
import {
  type UpdateModelInput,
  ModelNotFoundError,
} from "../../../../lib/modules/model-registry/model-registry.schema";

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

  const { modelId } = params;
  if (!modelId) {
    return jsonResponse({ error: "Model ID is required", code: "VALIDATION_ERROR" }, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const input: UpdateModelInput = {};
  if (body.displayName !== undefined) input.displayName = body.displayName as string;
  if (body.capabilities !== undefined) input.capabilities = body.capabilities as string[];
  if (body.contextWindow !== undefined) input.contextWindow = body.contextWindow as number;
  if (body.pricing !== undefined) input.pricing = body.pricing as UpdateModelInput["pricing"];
  if (body.pricingByModality !== undefined) input.pricingByModality = body.pricingByModality as UpdateModelInput["pricingByModality"];
  if (body.benchmarks !== undefined) input.benchmarks = body.benchmarks as UpdateModelInput["benchmarks"];
  if (body.latency !== undefined) input.latency = body.latency as UpdateModelInput["latency"];
  if (body.deploymentOptions !== undefined) input.deploymentOptions = body.deploymentOptions as string[];
  if (body.compliance !== undefined) input.compliance = body.compliance as UpdateModelInput["compliance"];
  if (body.modelCategory !== undefined) input.modelCategory = body.modelCategory as string;
  if (body.supportsLlmText !== undefined) input.supportsLlmText = body.supportsLlmText as boolean;
  if (body.supportsTextToImage !== undefined) input.supportsTextToImage = body.supportsTextToImage as boolean;
  if (body.supportsImageEditing !== undefined) input.supportsImageEditing = body.supportsImageEditing as boolean;
  if (body.supportsTextToSpeech !== undefined) input.supportsTextToSpeech = body.supportsTextToSpeech as boolean;
  if (body.supportsTextToVideo !== undefined) input.supportsTextToVideo = body.supportsTextToVideo as boolean;
  if (body.supportsImageToVideo !== undefined) input.supportsImageToVideo = body.supportsImageToVideo as boolean;
  if (body.artificialAnalysis !== undefined) input.artificialAnalysis = body.artificialAnalysis as UpdateModelInput["artificialAnalysis"];
  if (body.status !== undefined) input.status = body.status as UpdateModelInput["status"];
  if (body.dataQuality !== undefined) input.dataQuality = body.dataQuality as UpdateModelInput["dataQuality"];

  if (Object.keys(input).length === 0) {
    return jsonResponse({ error: "At least one field to update is required", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new ModelRegistryService(db);
    const model = await service.updateModel(modelId, input, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({ model });
  } catch (err) {
    if (err instanceof ModelNotFoundError) {
      return jsonResponse({ error: err.message, code: "MODEL_NOT_FOUND" }, 404);
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function DELETE({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { modelId } = params;
  if (!modelId) {
    return jsonResponse({ error: "Model ID is required", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new ModelRegistryService(db);
    await service.deprecateModel(modelId, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof ModelNotFoundError) {
      return jsonResponse({ error: err.message, code: "MODEL_NOT_FOUND" }, 404);
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
