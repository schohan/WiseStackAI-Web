import type { APIContext } from "astro";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  readJsonBody,
  withPromptAuth,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.create");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;
  const body = await readJsonBody(context);
  if (body instanceof Response) return body;

  const presetId = typeof body.presetId === "string" ? body.presetId : null;

  try {
    const prompt = await promptService(auth.db, auth.orgId).duplicate(id, auth.actor, presetId);
    return jsonResponse({ prompt }, 201);
  } catch (err) {
    return promptErrorResponse(err);
  }
}
