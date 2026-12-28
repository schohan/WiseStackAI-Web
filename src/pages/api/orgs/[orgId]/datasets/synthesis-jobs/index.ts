import { creditRefusal } from "../../../../../../lib/features/billing/workflows/accounts/credit-refusal";
import type { APIContext } from "astro";
import { describePiiTotals } from "../../../../../../lib/features/golden-datasets/workflows/datasets/pii-scan";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { requireProjectAccess } from "../../../../../../lib/modules/projects/project-access";
import { SynthesisJobInvalidStateError, parseSynthesisOptions } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { GoldenSynthesisService } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { isDatasetTaskType } from "../../../../../../lib/dataset-task-types";
import { GoldenSynthesisJobRepository } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository";
import { logger } from "../../../../../../lib/shared/logger";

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
  const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.read");
  if (permCheck instanceof Response) return permCheck;

  const project = await requireProjectAccess(db, orgId, session.user.id, url.searchParams.get("projectId"));
  if (project instanceof Response) return project;

  try {
    const jobs = await new GoldenSynthesisJobRepository(db, orgId).listDrafts(
      project._id,
      new ObjectId(session.user.id),
    );
    return jsonResponse({
      jobs: jobs.map((job) => ({
        jobId: job._id.toString(),
        datasetName: job.datasetName,
        status: job.status,
      })),
    });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Could not load dataset generation jobs" }, 500);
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
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const mode =
    body.mode === "from_documents" || body.mode === "from_images" || body.mode === "draft_criteria" || body.mode === "draft_cases"
      ? body.mode
      : "from_contexts";

  // Pre-filled images join an existing dataset, so they take its name. Criteria and case drafts make no dataset.
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (mode !== "from_images" && mode !== "draft_criteria" && mode !== "draft_cases" && name.length === 0) {
    return jsonResponse({ error: "name is required", code: "VALIDATION_ERROR" }, 400);
  }

  const project = await requireProjectAccess(db, orgId, session.user.id, body.projectId);
  if (project instanceof Response) return project;

  try {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(
      {
        mode,
        provider: "deepeval",
        name,
        description:
          typeof body.description === "string" ? body.description.trim() : undefined,
        teamId: project.teamId?.toString() ?? null,
        projectId: project._id.toString(),
        contexts: Array.isArray(body.contexts)
          ? (body.contexts as unknown[]).map((ctx) =>
              Array.isArray(ctx) ? ctx.map(String) : [],
            )
          : undefined,
        documentIds: Array.isArray(body.documentIds)
          ? body.documentIds.map(String)
          : undefined,
        fileIds: Array.isArray(body.fileIds) ? body.fileIds.map(String) : undefined,
        datasetId: typeof body.datasetId === "string" ? body.datasetId : undefined,
        criteriaDescription: typeof body.criteriaDescription === "string" ? body.criteriaDescription : undefined,
        casePrompt: typeof body.casePrompt === "string" ? body.casePrompt : undefined,
        caseContext: typeof body.caseContext === "string" ? body.caseContext : undefined,
        caseCount: typeof body.caseCount === "number" ? body.caseCount : undefined,
        caseExisting: Array.isArray(body.caseExisting) ? body.caseExisting.filter((text): text is string => typeof text === "string") : undefined,
        taskType: isDatasetTaskType(body.taskType) ? body.taskType : undefined,
        options: parseSynthesisOptions(body.options),
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(
      {
        jobId: job._id.toString(),
        status: job.status,
        creditsEstimated: job.creditsEstimated,
        ...(job.contextPii ? { piiWarning: describePiiTotals(job.contextPii) } : {}),
      },
      201,
    );
  } catch (err) {
    const noCredits = creditRefusal(err);
    if (noCredits) return jsonResponse(noCredits, 402);
    if (err instanceof SynthesisJobInvalidStateError) {
      return jsonResponse({ error: err.message, code: "SYNTHESIS_INVALID" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
