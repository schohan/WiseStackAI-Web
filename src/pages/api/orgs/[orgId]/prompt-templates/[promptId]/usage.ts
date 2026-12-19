import type { APIContext } from "astro";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  withPromptAuth,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

/** What still uses this prompt: projects that start from it and benchmarks that send it. */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;
  try {
    const usage = await promptService(auth.db, auth.orgId).usage(id, auth.actor);
    return jsonResponse({ usage });
  } catch (err) {
    return promptErrorResponse(err);
  }
}
