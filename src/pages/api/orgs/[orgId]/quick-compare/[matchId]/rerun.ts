import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  parseObjectId,
  trialErrorResponse,
  trialService,
  withQuickCompareAuth,
} from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-http";
import { serializeQuickCompare } from "../../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service";
import {
  loadPromptActor,
  withPromptProvenance,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withQuickCompareAuth(context, "quickCompare.run");
  if (auth instanceof Response) return auth;

  const trialId = parseObjectId(context.params.matchId, "matchId");
  if (trialId instanceof Response) return trialId;

  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const inferenceIds = Array.isArray(body.inferenceIds)
    ? body.inferenceIds.map(String).map((id) => id.trim()).filter(Boolean)
    : undefined;
  // A string replaces the file, null removes it, and an absent field keeps it.
  const attachmentFileId =
    body.attachmentFileId === null
      ? null
      : typeof body.attachmentFileId === "string" && body.attachmentFileId.trim()
        ? body.attachmentFileId.trim()
        : undefined;

  try {
    const actor = await loadPromptActor(
      auth.db,
      auth.orgId,
      auth.session.user.id,
      context.request.headers,
    );
    const service = trialService(auth.db, auth.orgId, auth);
    const trial = await service.rerun(
      trialId,
      {
        prompt,
        ...(inferenceIds ? { inferenceIds } : {}),
        ...(attachmentFileId !== undefined ? { attachmentFileId } : {}),
        mockScenario: typeof body.mockScenario === "string" ? body.mockScenario : undefined,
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
