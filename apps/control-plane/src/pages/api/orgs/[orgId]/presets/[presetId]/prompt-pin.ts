import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { requirePermission } from "../../../../../../lib/middleware";
import { PresetService } from "../../../../../../lib/modules/presets/preset.service";
import { PresetNotFoundError } from "../../../../../../lib/modules/presets/preset.schema";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  readJsonBody,
  withPromptAuth,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

/** Resolve the workspace the caller may change: preset.update, and private workspaces stay with their creator. */
async function resolveWorkspace(context: APIContext) {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;
  const permCheck = await requirePermission(auth.db, auth.session.user.id, auth.orgId, "preset.update");
  if (permCheck instanceof Response) return permCheck;
  const { presetId } = context.params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse({ error: "Invalid workspace ID", code: "INVALID_PRESET_ID" }, 400);
  }
  const presetOid = new ObjectId(presetId);
  const service = new PresetService(auth.db, auth.orgId);
  const preset = await service.getPreset(presetOid);
  const isCreator = preset?.createdBy.equals(auth.actor.userId) ?? false;
  if (!preset || (preset.visibility === "private" && !isCreator)) {
    return jsonResponse({ error: "Workspace not found", code: "PRESET_NOT_FOUND" }, 404);
  }
  return { auth, presetOid, service };
}

export async function PUT(context: APIContext): Promise<Response> {
  const resolved = await resolveWorkspace(context);
  if (resolved instanceof Response) return resolved;
  const { auth, presetOid, service } = resolved;

  const body = await readJsonBody(context);
  if (body instanceof Response) return body;
  const templateId = parsePromptId(typeof body.templateId === "string" ? body.templateId : undefined);
  if (templateId instanceof Response) return templateId;
  const version = body.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return jsonResponse({ error: "version must be a positive integer", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    // Throws when the caller cannot read the prompt or the version does not exist.
    const prompt = await promptService(auth.db, auth.orgId).getVersion(templateId, version, auth.actor);
    const preset = await service.setPinnedPrompt(
      presetOid,
      { templateId, version },
      { headers: context.request.headers, actorId: auth.actor.userId },
    );
    return jsonResponse({ pinnedPrompt: preset.pinnedPrompt, prompt });
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse({ error: "Workspace not found", code: "PRESET_NOT_FOUND" }, 404);
    }
    return promptErrorResponse(err);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const resolved = await resolveWorkspace(context);
  if (resolved instanceof Response) return resolved;
  const { auth, presetOid, service } = resolved;
  try {
    await service.setPinnedPrompt(presetOid, null, {
      headers: context.request.headers,
      actorId: auth.actor.userId,
    });
    return jsonResponse({ pinnedPrompt: null });
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse({ error: "Workspace not found", code: "PRESET_NOT_FOUND" }, 404);
    }
    return promptErrorResponse(err);
  }
}
