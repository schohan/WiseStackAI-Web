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
  SynthesisJobInvalidStateError,
  SynthesisJobNotFoundError,
  SynthesisReviewConflictError,
} from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { parseReviewPatch } from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/review-edits";
import { GoldenSynthesisService } from "../../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { formatRunModel, type RunModelSnapshot } from "../../../../../../../lib/modules/platform-models/run-model";
import { logger } from "../../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function serializeJob(job: {
  _id: ObjectId;
  status: string;
  mode: string;
  provider: string;
  progress: number;
  draftSamples: unknown[];
  draftCriteria?: string[];
  creditsEstimated: number;
  creditsCharged: number;
  errorMessage?: string;
  resultDatasetId?: ObjectId;
  resultVersion?: number;
  documentIds?: ObjectId[];
  datasetName?: string;
  model?: RunModelSnapshot;
}) {
  return {
    jobId: job._id.toString(),
    status: job.status,
    mode: job.mode,
    provider: job.provider,
    modelLabel: job.model ? formatRunModel(job.model) : "Model was not recorded",
    progress: job.progress,
    draftSamples: job.draftSamples,
    ...(job.draftCriteria ? { draftCriteria: job.draftCriteria } : {}),
    creditsEstimated: job.creditsEstimated,
    creditsCharged: job.creditsCharged,
    errorMessage: job.errorMessage,
    resultDatasetId: job.resultDatasetId?.toString(),
    resultVersion: job.resultVersion,
    // Lets a failed image batch start again without uploading the images twice.
    ...(job.mode === "from_images" ? { fileIds: (job.documentIds ?? []).map(String) } : {}),
    datasetName: job.datasetName,
  };
}

export async function GET({ params, request }: APIContext): Promise<Response> {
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
  const jobAccess = await requireSynthesisJobAccess(db, orgId, session.user.id, params.jobId);
  if (jobAccess) return jobAccess;

  const jobId = params.jobId;
  if (!jobId || !ObjectId.isValid(jobId)) {
    return jsonResponse({ error: "Invalid job id", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.getJob(new ObjectId(jobId));
    return jsonResponse({ ...serializeJob(job), needsSave: await service.needsSave(job), review: await service.reviewState(job) });
  } catch (err) {
    if (err instanceof SynthesisJobNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

/** Keeps changes made while checking generated questions: `{ revision, edits, name?, description? }`. */
export async function PATCH({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.create");
  if (permCheck instanceof Response) return permCheck;
  const jobAccess = await requireSynthesisJobAccess(db, orgId, session.user.id, params.jobId);
  if (jobAccess) return jobAccess;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || !Number.isInteger(body.revision)) {
    return jsonResponse({ error: "revision is required", code: "VALIDATION_ERROR" }, 400);
  }
  const patch = parseReviewPatch(body);
  if ("error" in patch) return jsonResponse({ error: patch.error, code: "VALIDATION_ERROR" }, 400);
  try {
    return jsonResponse(await new GoldenSynthesisService(db, orgId).saveReview(new ObjectId(params.jobId), body.revision as number, patch));
  } catch (err) {
    if (err instanceof SynthesisReviewConflictError) return jsonResponse({ error: err.message, code: "REVIEW_CONFLICT" }, 409);
    if (err instanceof SynthesisJobNotFoundError) return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    if (err instanceof SynthesisJobInvalidStateError) return jsonResponse({ error: err.message, code: "SYNTHESIS_INVALID" }, 400);
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function DELETE({ params, request }: APIContext): Promise<Response> {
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

  try {
    const service = new GoldenSynthesisService(db, orgId);
    await service.cancelJob(new ObjectId(jobId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({ cancelled: true });
  } catch (err) {
    if (err instanceof SynthesisJobInvalidStateError) {
      return jsonResponse({ error: err.message, code: "SYNTHESIS_INVALID" }, 409);
    }
    if (err instanceof SynthesisJobNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
