import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { AnalysisService } from "../../../../../lib/modules/analysis/analysis.service";
import { AnalysisValidationError } from "../../../../../lib/modules/analysis/analysis.schema";
import { logger } from "../../../../../lib/shared/logger";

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

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "model.browse",
  );
  if (permCheck instanceof Response) return permCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (!Array.isArray(body.modelIds)) {
    return jsonResponse(
      { error: "modelIds must be an array of strings", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const modelIds = (body.modelIds as unknown[]).filter(
    (id): id is string => typeof id === "string" && ObjectId.isValid(id),
  );

  if (modelIds.length < 2) {
    return jsonResponse(
      { error: "At least 2 valid model IDs are required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (modelIds.length > 10) {
    return jsonResponse(
      { error: "Maximum 10 models can be compared at once", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const projectId =
    typeof body.projectId === "string" && ObjectId.isValid(body.projectId)
      ? (body.projectId as string)
      : undefined;

  try {
    const service = new AnalysisService(db, orgId);
    const result = await service.compareModels(modelIds, projectId, {
      workloadProfile:
        body.workloadProfile && typeof body.workloadProfile === "object"
          ? (body.workloadProfile as { scenario?: "low" | "base" | "high" })
          : undefined,
      inlineScenario:
        body.inlineScenario && typeof body.inlineScenario === "object"
          ? (body.inlineScenario as {
              name: string;
              scenario: {
                requestsPerPeriod: number;
                requestPeriod: "day" | "month";
                inputTokensPerRequest: number;
                outputTokensPerRequest: number;
                daysPerMonth: number;
              };
            })
          : undefined,
    });
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof AnalysisValidationError) {
      return jsonResponse(
        { error: err.message, code: "VALIDATION_ERROR" },
        400,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
