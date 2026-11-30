import type { APIContext } from "astro";
import { readTaskFields } from "../../../../../lib/dataset-task-types";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import { GoldenDatasetService } from "../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import {
  DatasetNameConflictError,
  DatasetLimitError,
  DatasetStorageLimitError,
  DatasetFormatError,
} from "../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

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

  const presetIdParam =
    url.searchParams.get("presetId") ?? url.searchParams.get("workspaceId");
  const presetId =
    presetIdParam && ObjectId.isValid(presetIdParam)
      ? new ObjectId(presetIdParam)
      : undefined;

  const benchmarkIdParam = url.searchParams.get("benchmarkId");
  const benchmarkId =
    benchmarkIdParam && ObjectId.isValid(benchmarkIdParam)
      ? new ObjectId(benchmarkIdParam)
      : undefined;

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    url.searchParams.get("teamId"),
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  const projectIdParam = url.searchParams.get("projectId");
  const projectId =
    projectIdParam && ObjectId.isValid(projectIdParam)
      ? new ObjectId(projectIdParam)
      : undefined;

  try {
    const service = new GoldenDatasetService(db, orgId);
    const datasets = await service.listDatasets(
      teamIdResult ?? undefined,
      projectId,
      presetId,
      benchmarkId,
    );
    return jsonResponse({ datasets });
  } catch {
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

  const scope =
    body.scope === "org" || body.scope === "team" || body.scope === "benchmark"
      ? body.scope
      : "team";

  const bodyTeamId =
    typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;
  const teamIdResult =
    scope === "org"
      ? null
      : await resolveTeamIdForRequest(
          db,
          request,
          orgId,
          session.user.id,
          bodyTeamId,
        );
  if (teamIdResult instanceof Response) return teamIdResult;

  if (scope === "benchmark") {
    const benchmarkId = body.benchmarkId;
    if (typeof benchmarkId !== "string" || !ObjectId.isValid(benchmarkId)) {
      return jsonResponse(
        { error: "benchmarkId is required for benchmark-scoped datasets", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  if (
    body.projectId !== undefined &&
    body.projectId !== null &&
    (typeof body.projectId !== "string" || !ObjectId.isValid(body.projectId))
  ) {
    return jsonResponse(
      { error: "projectId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const taskFields = readTaskFields(body);
  if ("error" in taskFields) {
    return jsonResponse({ error: taskFields.error, code: "VALIDATION_ERROR" }, 400);
  }

  if (body.format !== "json" && body.format !== "csv" && body.format !== "jsonl") {
    return jsonResponse(
      { error: "format must be 'json', 'csv', or 'jsonl'", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (!body.samples || !Array.isArray(body.samples)) {
    return jsonResponse(
      { error: "samples must be an array", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const format = body.format as "json" | "csv" | "jsonl";
    const samples = GoldenDatasetService.parseSamples(
      format === "jsonl" ? (body.samples as string) : body.samples,
      format,
    );

    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.createDataset(
      {
        scope,
        teamId: teamIdResult ? teamIdResult.toString() : null,
        benchmarkId: body.benchmarkId as string | undefined,
        presetId: body.presetId as string | undefined,
        projectId: body.projectId as string | undefined,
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
    if (err instanceof DatasetStorageLimitError) {
      return jsonResponse(
        { error: err.message, code: "DATASET_STORAGE_LIMIT" },
        403,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
