import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { toCustomerEvaluation } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import { EvaluationAcceptChampionError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-governance.schema";
import { DatasetNotFoundError } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { PresetDatasetTeamMismatchError } from "../../../../../../lib/modules/presets/preset.schema";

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
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "evaluation.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const { evaluationId } = params;
  if (!evaluationId || !ObjectId.isValid(evaluationId)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const unlink = body.datasetId === null || body.unlink === true;
  let linkInput: { datasetId: string; datasetVersion: number } | null = null;

  if (!unlink) {
    const datasetId = body.datasetId;
    const datasetVersion = body.datasetVersion;
    if (
      typeof datasetId !== "string" ||
      !ObjectId.isValid(datasetId) ||
      typeof datasetVersion !== "number"
    ) {
      return jsonResponse(
        {
          error: "datasetId and datasetVersion are required to link",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
    linkInput = { datasetId, datasetVersion };
  }

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.linkCanonicalDataset(
      new ObjectId(evaluationId),
      linkInput,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse({ evaluation: toCustomerEvaluation(evaluation) });
  } catch (err) {
    if (err instanceof EvaluationNotFoundError || err instanceof DatasetNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (
      err instanceof EvaluationAcceptChampionError ||
      err instanceof PresetDatasetTeamMismatchError
    ) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
