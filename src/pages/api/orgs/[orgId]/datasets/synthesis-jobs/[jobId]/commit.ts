import type { APIContext } from "astro";
import { requireSynthesisJobAccess } from "../../../../../../../lib/features/golden-datasets/workflows/datasets/dataset-access";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import {
  DatasetFormatError,
  DatasetLimitError,
  DatasetNameConflictError,
  DatasetStorageLimitError,
} from "../../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { GoldenDatasetService } from "../../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";
import { InsufficientCreditsError } from "../../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import {
  SynthesisJobInvalidStateError,
  SynthesisJobNotFoundError,
  SynthesisReviewConflictError,
} from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { GoldenSynthesisService } from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { logger } from "../../../../../../../lib/shared/logger";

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
    "dataset.create",
  );
  if (permCheck instanceof Response) return permCheck;
  const jobAccess = await requireSynthesisJobAccess(db, orgId, session.user.id, params.jobId);
  if (jobAccess) return jobAccess;

  const jobId = params.jobId;
  if (!jobId || !ObjectId.isValid(jobId)) {
    return jsonResponse({ error: "Invalid job id", code: "VALIDATION_ERROR" }, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  // Without samples the stored drafts are saved, with the changes made while checking them.
  if (body.samples !== undefined && !Array.isArray(body.samples)) {
    return jsonResponse({ error: "samples must be an array", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const samples = body.samples === undefined ? null : GoldenDatasetService.parseSamples(body.samples as unknown[], "json");
    const service = new GoldenSynthesisService(db, orgId);
    const dataset = await service.commitJob(new ObjectId(jobId), samples, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    }, typeof body.revision === "number" ? body.revision : undefined);

    return jsonResponse(
      {
        datasetId: dataset._id.toString(),
        name: dataset.name,
        currentVersion: dataset.currentVersion,
      },
      201,
    );
  } catch (err) {
    if (err instanceof SynthesisJobNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof SynthesisReviewConflictError) {
      return jsonResponse({ error: err.message, code: "REVIEW_CONFLICT" }, 409);
    }
    if (err instanceof SynthesisJobInvalidStateError || err instanceof DatasetFormatError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    if (err instanceof InsufficientCreditsError) {
      return jsonResponse({ error: err.message, code: "INSUFFICIENT_CREDITS" }, 402);
    }
    if (err instanceof DatasetNameConflictError) {
      return jsonResponse({ error: err.message, code: "DATASET_NAME_CONFLICT" }, 409);
    }
    if (err instanceof DatasetLimitError || err instanceof DatasetStorageLimitError) {
      return jsonResponse({ error: err.message, code: "DATASET_LIMIT" }, 403);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
