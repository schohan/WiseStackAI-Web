import type { APIContext } from "astro";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  withPromptAuth,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

/** Workspaces that pin this prompt, so an editor sees what a change affects. */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;
  try {
    const workspaces = await promptService(auth.db, auth.orgId).pinnedBy(id, auth.actor);
    return jsonResponse({ workspaces });
  } catch (err) {
    return promptErrorResponse(err);
  }
}
