import { creditRefusal } from "../../../../../lib/features/billing/workflows/accounts/credit-refusal";
import type { APIContext } from "astro";
import { readTaskFields } from "../../../../../lib/dataset-task-types";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { requireProjectAccess } from "../../../../../lib/modules/projects/project-access";
import { GoldenDatasetService } from "../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import { readImportRequest } from "../../../../../lib/features/golden-datasets/workflows/datasets/import-request";
import {
  DatasetNameConflictError,
  DatasetLimitError,
  DatasetStorageLimitError,
  DatasetFormatError,
} from "../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "dataset.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const project = await requireProjectAccess(db, orgId, session.user.id, url.searchParams.get("projectId"));
  if (project instanceof Response) return project;

  try {
    const service = new GoldenDatasetService(db, orgId);
    const rows = await service.listDatasets(project._id);
    const counts = await service.useCounts(rows.map((dataset) => dataset._id));
    const datasets = rows.map((dataset) => ({ ...dataset, usedBy: counts.get(dataset._id.toString()) ?? 0 }));
    const quickCompareId = url.searchParams.get("quickCompareId");
    if (!quickCompareId) return jsonResponse({ datasets });
    const found = await service.findDatasetForQuickCompare(quickCompareId);
    const visible = found && datasets.some((dataset) => dataset._id.equals(found._id));
    return jsonResponse({
      datasets,
      linkedDataset: visible && found
        ? {
            _id: found._id.toString(),
            name: found.name,
            ...(found.taskType ? { taskType: found.taskType } : {}),
          }
        : null,
    });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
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
    "dataset.create",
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

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const project = await requireProjectAccess(db, orgId, session.user.id, body.projectId);
  if (project instanceof Response) return project;

  const taskFields = readTaskFields(body);
  if ("error" in taskFields) {
    return jsonResponse({ error: taskFields.error, code: "VALIDATION_ERROR" }, 400);
  }

  const upload = readImportRequest(body);
  if ("error" in upload) {
    return jsonResponse({ error: upload.error, code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const format = upload.format;
    const samples = GoldenDatasetService.parseSamples(upload.data, format, upload.source);

    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.createDataset(
      {
        projectId: project._id.toString(),
        name: (body.name as string).trim(),
        description:
          body.description && typeof body.description === "string"
            ? body.description.trim()
            : undefined,
        format: format === "jsonl" ? "json" : format,
        ...taskFields.value,
      },
      samples,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(dataset, 201);
  } catch (err) {
    if (err instanceof DatasetFormatError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_FORMAT_ERROR" },
        400,
      );
    }
    if (err instanceof DatasetNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof DatasetLimitError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_LIMIT_REACHED" },
        403,
      );
    }
    const noCredits = creditRefusal(err);
    if (noCredits) return jsonResponse(noCredits, 402);
    if (err instanceof DatasetStorageLimitError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_STORAGE_LIMIT" },
        403,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
