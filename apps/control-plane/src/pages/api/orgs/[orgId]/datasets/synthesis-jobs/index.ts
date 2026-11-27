import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../../lib/middleware";
import { SynthesisJobInvalidStateError } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { GoldenSynthesisService } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service";
import { GoldenSynthesisJobRepository } from "../../../../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis-job.repository";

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

  const evaluationId = url.searchParams.get("evaluationId");
  if (evaluationId !== null && !ObjectId.isValid(evaluationId)) {
    return jsonResponse({ error: "A valid evaluation ID is required" }, 400);
  }

  const teamId = await resolveTeamIdForRequest(
    db, request, orgId, session.user.id, url.searchParams.get("teamId"),
  );
  if (teamId instanceof Response) return teamId;

  try {
    const jobs = await new GoldenSynthesisJobRepository(db, orgId).listDrafts(
      evaluationId ? new ObjectId(evaluationId) : null,
      new ObjectId(session.user.id),
      teamId,
    );
    return jsonResponse({
      jobs: jobs.map((job) => ({
        jobId: job._id.toString(),
        datasetName: job.datasetName,
        datasetScope: job.datasetScope,
        status: job.status,
      })),
    });
  } catch {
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

  const mode = body.mode === "from_documents" ? "from_documents" : "from_contexts";
  const scope =
    body.scope === "org" || body.scope === "team" || body.scope === "evaluation"
      ? body.scope
      : "team";

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse({ error: "name is required", code: "VALIDATION_ERROR" }, 400);
  }

  const bodyTeamId =
    typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;
  const teamIdResult =
    scope === "org"
      ? null
      : await resolveTeamIdForRequest(db, request, orgId, session.user.id, bodyTeamId);
  if (teamIdResult instanceof Response) return teamIdResult;

  try {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(
      {
        mode,
        provider: "deepeval",
        name: body.name.trim(),
        description:
          typeof body.description === "string" ? body.description.trim() : undefined,
        scope,
        teamId: teamIdResult ? teamIdResult.toString() : null,
        presetId: typeof body.presetId === "string" ? body.presetId : undefined,
        evaluationId: typeof body.evaluationId === "string" ? body.evaluationId : undefined,
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
        contexts: Array.isArray(body.contexts)
          ? (body.contexts as unknown[]).map((ctx) =>
              Array.isArray(ctx) ? ctx.map(String) : [],
            )
          : undefined,
        documentIds: Array.isArray(body.documentIds)
          ? body.documentIds.map(String)
          : undefined,
        options:
          body.options && typeof body.options === "object"
            ? {
                maxGoldensPerContext:
                  typeof (body.options as Record<string, unknown>).maxGoldensPerContext ===
                  "number"
                    ? ((body.options as Record<string, unknown>).maxGoldensPerContext as number)
                    : undefined,
                includeExpectedOutput:
                  typeof (body.options as Record<string, unknown>).includeExpectedOutput ===
                  "boolean"
                    ? ((body.options as Record<string, unknown>).includeExpectedOutput as boolean)
                    : undefined,
                singleTurn: true,
              }
            : undefined,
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
      },
      201,
    );
  } catch (err) {
    if (err instanceof SynthesisJobInvalidStateError) {
      return jsonResponse({ error: err.message, code: "SYNTHESIS_INVALID" }, 400);
    }
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
