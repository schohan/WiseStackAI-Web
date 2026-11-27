import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import {
  jsonResponse,
  quickPromptErrorResponse,
  quickPromptService,
  readJsonBody,
  withModelMatcherAuth,
} from "../../../../../lib/modules/quick-prompt/quick-prompt-http";
import { serializeQuickPrompt } from "../../../../../lib/modules/quick-prompt/quick-prompt.service";
import { QUICK_PROMPT_MAX_CHARS } from "../../../../../lib/modules/quick-prompt/quick-prompt.schema";
import {
  loadPromptActor,
  withPromptProvenance,
} from "../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.read");
  if (auth instanceof Response) return auth;

  try {
    const service = quickPromptService(auth.db, auth.orgId);
    return jsonResponse(await service.estimate());
  } catch (err) {
    return quickPromptErrorResponse(err);
  }
}

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.run");
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(context);
  if (body instanceof Response) return body;

  const inferenceId = typeof body.inferenceId === "string" ? body.inferenceId : "";
  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const promptTemplateId =
    typeof body.promptTemplateId === "string" ? body.promptTemplateId : undefined;
  const teamId = typeof body.teamId === "string" ? body.teamId : undefined;
  const projectId = typeof body.projectId === "string" ? body.projectId : undefined;
  const workspaceId =
    typeof body.workspaceId === "string"
      ? body.workspaceId
      : typeof body.presetId === "string"
        ? body.presetId
        : undefined;
  if (!inferenceId.trim() || !prompt.trim()) {
    return jsonResponse(
      { error: "inferenceId and prompt are required", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (prompt.trim().length > QUICK_PROMPT_MAX_CHARS) {
    return jsonResponse(
      {
        error: `prompt must be at most ${QUICK_PROMPT_MAX_CHARS} characters`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  try {
    const service = quickPromptService(auth.db, auth.orgId);
    const actor = await loadPromptActor(
      auth.db,
      auth.orgId,
      auth.session.user.id,
      context.request.headers,
    );
    const run = await service.createAndRun(
      { inferenceId, prompt, promptTemplateId, teamId, projectId, workspaceId },
      {
        headers: context.request.headers,
        actorId: new ObjectId(auth.session.user.id),
        canManageOrg: actor.canManageOrg,
      },
    );
    return jsonResponse(
      {
        run: await withPromptProvenance(
          auth.db,
          auth.orgId,
          auth.session.user.id,
          context.request.headers,
          serializeQuickPrompt(run),
        ),
      },
      202,
    );
  } catch (err) {
    return quickPromptErrorResponse(err);
  }
}
