import type { APIContext } from "astro";
import {
  jsonResponse,
  parseObjectId,
  quickPromptErrorResponse,
  quickPromptService,
  withModelMatcherAuth,
} from "../../../../../lib/modules/quick-prompt/quick-prompt-http";
import { serializeQuickPrompt } from "../../../../../lib/modules/quick-prompt/quick-prompt.service";
import { withPromptProvenance } from "../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.read");
  if (auth instanceof Response) return auth;

  const runId = parseObjectId(context.params.promptId, "promptId");
  if (runId instanceof Response) return runId;

  try {
    const service = quickPromptService(auth.db, auth.orgId);
    const run = await service.get(runId);
    return jsonResponse({
      run: await withPromptProvenance(
        auth.db,
        auth.orgId,
        auth.session.user.id,
        context.request.headers,
        serializeQuickPrompt(run),
      ),
    });
  } catch (err) {
    return quickPromptErrorResponse(err);
  }
}
