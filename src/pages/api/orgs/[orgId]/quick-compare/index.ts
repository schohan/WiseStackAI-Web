import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { resolveTeamIdForRequest } from "../../../../../lib/middleware";
import {
  jsonResponse,
  parseObjectId,
  readAttachmentFileIds,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { serializeQuickCompare } from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";
import { readMustHaves } from "../../../../../lib/must-haves";
import { attachCreators } from "../../../../../lib/modules/auth/creator-profiles";
import {
  loadPromptActor,
  withPromptProvenance,
} from "../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.read");
  if (auth instanceof Response) return auth;

  const projectIdParam =
    context.url.searchParams.get("projectId") ??
    context.url.searchParams.get("projectId");
  const projectId = parseObjectId(projectIdParam ?? undefined, "projectId");
  if (projectId instanceof Response) return projectId;

  const archived = context.url.searchParams.get("archived") === "true";

  try {
    const service = trialService(auth.db, auth.orgId, auth);
    const trials = await service.listByProject(projectId, { archived });
    return jsonResponse({
      trials: await attachCreators(auth.db, trials.map(serializeQuickCompare)),
    });
  } catch (err) {
    return trialErrorResponse(err);
  }
}

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.run");
  if (auth instanceof Response) return auth;

  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const projectId =
    typeof body.projectId === "string"
      ? body.projectId
      : typeof body.projectId === "string"
        ? body.projectId
        : "";
  if (!projectId) {
    return jsonResponse({ error: "projectId is required", code: "VALIDATION_ERROR" }, 400);
  }

  const categoryId = typeof body.categoryId === "string" ? body.categoryId.trim() : "";
  if (!categoryId) {
    return jsonResponse({ error: "categoryId is required", code: "VALIDATION_ERROR" }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const promptTemplateId =
    typeof body.promptTemplateId === "string" ? body.promptTemplateId : undefined;
  const promptTemplateVersion =
    typeof body.promptTemplateVersion === "number" && Number.isInteger(body.promptTemplateVersion) && body.promptTemplateVersion > 0
      ? body.promptTemplateVersion
      : undefined;
  const promptVariables =
    body.promptVariables && typeof body.promptVariables === "object" && !Array.isArray(body.promptVariables)
      ? Object.fromEntries(
          Object.entries(body.promptVariables as Record<string, unknown>)
            .filter(([key, value]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && typeof value === "string")
            .map(([key, value]) => [key, value as string]),
        )
      : undefined;
  const contextText = typeof body.context === "string" ? body.context : undefined;
  const providers = [
    ...(Array.isArray(body.providerSlugs) ? body.providerSlugs.map(String) : []),
    ...(typeof body.providers === "string" ? body.providers.split(",") : []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const topNRaw = body.topN;
  const topN = typeof topNRaw === "number" && Number.isFinite(topNRaw) ? topNRaw : undefined;
  const inferenceIds = Array.isArray(body.inferenceIds)
    ? body.inferenceIds.map(String).map((id) => id.trim()).filter(Boolean)
    : undefined;

  const mustHaves = body.mustHaves == null ? undefined : readMustHaves(body.mustHaves);
  if (mustHaves === null) {
    return jsonResponse({ error: "mustHaves must be numbers above 0", code: "VALIDATION_ERROR" }, 400);
  }

  const bodyTeamId =
    typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;
  const teamIdResult = await resolveTeamIdForRequest(
    auth.db,
    context.request,
    auth.orgId,
    auth.session.user.id,
    bodyTeamId,
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  try {
    const actor = await loadPromptActor(
      auth.db,
      auth.orgId,
      auth.session.user.id,
      context.request.headers,
    );
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.createAndRun(
      {
        projectId,
        teamId: teamIdResult ? teamIdResult.toString() : null,
        scenarioId: typeof body.scenarioId === "string" && body.scenarioId.trim() ? body.scenarioId.trim() : null,
        categoryId,
        providerSlugs: providers.length ? providers : undefined,
        topN,
        inferenceIds,
        name: typeof body.name === "string" ? body.name : undefined,
        prompt,
        promptTemplateId,
        promptTemplateVersion,
        promptVariables,
        context: contextText,
        attachmentFileIds: readAttachmentFileIds(body) ?? undefined,
        mustHaves,
        mockScenario: typeof body.mockScenario === "string" ? body.mockScenario : undefined,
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
      },
      {
        headers: context.request.headers,
        actorId: new ObjectId(auth.session.user.id),
        canManageOrg: actor.canManageOrg,
      },
    );
    return jsonResponse(
      {
        trial: await withPromptProvenance(
          auth.db,
          auth.orgId,
          auth.session.user.id,
          context.request.headers,
          serializeQuickCompare(trial),
        ),
      },
      202,
    );
  } catch (err) {
    return trialErrorResponse(err);
  }
}
