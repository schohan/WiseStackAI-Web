import type { APIContext } from "astro";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  withPromptAuth,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.create");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;

  try {
    const prompt = await promptService(auth.db, auth.orgId).duplicate(id, auth.actor);
    return jsonResponse({ prompt }, 201);
  } catch (err) {
    return promptErrorResponse(err);
  }
}
