import type { APIContext } from "astro";
import {
  jsonResponse,
  parseObjectId,
  quickPromptErrorResponse,
  quickPromptService,
  withModelMatcherAuth,
} from "../../../../../lib/modules/quick-prompt/quick-prompt-http";
import { serializeQuickPrompt } from "../../../../../lib/modules/quick-prompt/quick-prompt.service";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withModelMatcherAuth(context, "modelMatcher.read");
  if (auth instanceof Response) return auth;

  const runId = parseObjectId(context.params.promptId, "promptId");
  if (runId instanceof Response) return runId;

  try {
    const service = quickPromptService(auth.db, auth.orgId);
    const run = await service.get(runId);
    return jsonResponse({ run: serializeQuickPrompt(run) });
  } catch (err) {
    return quickPromptErrorResponse(err);
  }
}
