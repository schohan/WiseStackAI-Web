import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import { exampleErrorResponse, exampleJson } from "../../../../../../../lib/features/examples/example-http";
import { ExampleShowcaseService } from "../../../../../../../lib/features/examples/example-showcase.service";
import { requireAuth, requirePermission, resolveTeamIdForRequest, resolveTenantContext } from "../../../../../../../lib/middleware";

export const prerender = false;

export async function POST({ request, params }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const workspaceId = params.workspaceId ?? "";
  if (!ObjectId.isValid(workspaceId)) {
    return exampleJson({ error: "workspaceId is invalid", code: "VALIDATION_ERROR" }, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return exampleJson({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const kind = typeof body.kind === "string" ? body.kind : "";
  const scenarioId = typeof body.scenarioId === "string" ? body.scenarioId : "";
  const teamId = typeof body.teamId === "string" ? body.teamId : "";
  if (!teamId || !ObjectId.isValid(teamId)) {
    return exampleJson({ error: "teamId is required", code: "VALIDATION_ERROR" }, 400);
  }
  const permission = kind === "model-match" ? "modelMatcher.run" : "evaluation.run";
  const allowed = await requirePermission(db, session.user.id, orgId, permission);
  if (allowed instanceof Response) return allowed;
  const resolvedTeamId = await resolveTeamIdForRequest(db, request, orgId, session.user.id, teamId);
  if (resolvedTeamId instanceof Response) return resolvedTeamId;

  try {
    const result = await new ExampleShowcaseService(db).startWorkspaceRun({
      orgId,
      workspaceId: new ObjectId(workspaceId),
      teamId: resolvedTeamId.toString(),
      kind,
      scenarioId,
      confirm: body.confirm === true,
      copy: body.copy === true,
      adapt: body.adapt === true,
      actor: { actorId: new ObjectId(session.user.id), headers: request.headers },
    });
    if ("copied" in result) return exampleJson(result, 200);
    return exampleJson(result, result.confirmRequired ? 200 : 202);
  } catch (err) {
    return exampleErrorResponse(err);
  }
}
