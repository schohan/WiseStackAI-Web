import type { APIContext } from "astro";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  readJsonBody,
  withPromptAuth,
} from "../../../../../lib/modules/prompts/prompt-http";
import type { PromptVisibility } from "../../../../../lib/modules/prompts/prompt.schema";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;

  try {
    const prompt = await promptService(auth.db, auth.orgId).get(id, auth.actor);
    return jsonResponse({ prompt });
  } catch (err) {
    return promptErrorResponse(err);
  }
}

export async function PUT(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.update");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;
  const body = await readJsonBody(context);
  if (body instanceof Response) return body;

  try {
    const prompt = await promptService(auth.db, auth.orgId).update(
      id,
      {
        name: typeof body.name === "string" ? body.name : "",
        body: typeof body.body === "string" ? body.body : "",
        description: typeof body.description === "string" ? body.description : null,
        visibility:
          typeof body.visibility === "string" ? (body.visibility as PromptVisibility) : "private",
        teamId: typeof body.teamId === "string" ? body.teamId : null,
      },
      auth.actor,
    );
    return jsonResponse({ prompt });
  } catch (err) {
    return promptErrorResponse(err);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.delete");
  if (auth instanceof Response) return auth;
  const id = parsePromptId(context.params.promptId);
  if (id instanceof Response) return id;

  try {
    await promptService(auth.db, auth.orgId).delete(id, auth.actor);
    return jsonResponse({ ok: true });
  } catch (err) {
    return promptErrorResponse(err);
  }
}
