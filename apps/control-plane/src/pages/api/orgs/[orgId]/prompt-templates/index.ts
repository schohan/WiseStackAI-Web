import type { APIContext } from "astro";
import {
  jsonResponse,
  promptErrorResponse,
  promptService,
  readJsonBody,
  withPromptAuth,
} from "../../../../../lib/modules/prompts/prompt-http";
import {
  PROMPT_LIST_MAX,
  PROMPT_VISIBILITIES,
  type PromptVisibility,
} from "../../../../../lib/modules/prompts/prompt.schema";

export const prerender = false;

function visibilityParam(raw: string | null): PromptVisibility | undefined {
  if (!raw) return undefined;
  return PROMPT_VISIBILITIES.includes(raw as PromptVisibility)
    ? (raw as PromptVisibility)
    : undefined;
}

export async function GET(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;

  const params = context.url.searchParams;
  const limitRaw = Number(params.get("limit") ?? PROMPT_LIST_MAX);
  const offsetRaw = Number(params.get("offset") ?? 0);

  try {
    const result = await promptService(auth.db, auth.orgId).list(
      {
        presetId: params.get("presetId"),
        excludePresetId: params.get("excludePresetId"),
        visibility: visibilityParam(params.get("visibility")),
        mine: params.get("mine") === "1",
        q: params.get("q") ?? undefined,
        limit: Number.isFinite(limitRaw) ? limitRaw : PROMPT_LIST_MAX,
        offset: Number.isFinite(offsetRaw) ? offsetRaw : 0,
      },
      auth.actor,
    );
    return jsonResponse(result);
  } catch (err) {
    return promptErrorResponse(err);
  }
}

export async function POST(context: APIContext): Promise<Response> {
  const auth = await withPromptAuth(context, "prompt.create");
  if (auth instanceof Response) return auth;

  const body = await readJsonBody(context);
  if (body instanceof Response) return body;

  try {
    const created = await promptService(auth.db, auth.orgId).create(
      {
        name: typeof body.name === "string" ? body.name : "",
        body: typeof body.body === "string" ? body.body : "",
        description: typeof body.description === "string" ? body.description : null,
        visibility:
          typeof body.visibility === "string" ? (body.visibility as PromptVisibility) : "private",
        teamId: typeof body.teamId === "string" ? body.teamId : null,
        presetId: typeof body.presetId === "string" ? body.presetId : null,
      },
      auth.actor,
    );
    return jsonResponse({ prompt: created }, 201);
  } catch (err) {
    return promptErrorResponse(err);
  }
}
