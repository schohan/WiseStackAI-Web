import type { APIContext } from "astro";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  withPromptAuth,
} from "../../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

/** One version's text. Runs and workspace pins refer to versions, never the moving current body. */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;
  const version = Number(context.params.version);
  if (!Number.isInteger(version) || version < 1) {
    return jsonResponse({ error: "version must be a positive integer", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    const prompt = await promptService(auth.db, auth.orgId).getVersion(id, version, auth.actor);
    return jsonResponse({ prompt });
  } catch (err) {
    return promptErrorResponse(err);
  }
}
