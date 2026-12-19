import type { APIContext } from "astro";
import { projectOwnerId } from "../../../../../../lib/modules/projects/project-owner";
import { ObjectId } from "mongodb";
import { requirePermission } from "../../../../../../lib/middleware";
import { ProjectService } from "../../../../../../lib/modules/projects/project.service";
import { ProjectNotFoundError } from "../../../../../../lib/modules/projects/project.schema";
import {
  jsonResponse,
  parsePromptId,
  promptErrorResponse,
  promptService,
  readJsonBody,
  withPromptAuth,
} from "../../../../../../lib/modules/prompts/prompt-http";

export const prerender = false;

/** Resolve the project the caller may change: project.update, and private projects stay with their creator. */
async function resolveProject(context: APIContext) {
  const auth = await withPromptAuth(context, "prompt.read");
  if (auth instanceof Response) return auth;
  const permCheck = await requirePermission(auth.db, auth.session.user.id, auth.orgId, "project.update");
  if (permCheck instanceof Response) return permCheck;
  const { projectId } = context.params;
  if (!projectId || !ObjectId.isValid(projectId)) {
    return jsonResponse({ error: "Invalid project ID", code: "INVALID_PROJECT_ID" }, 400);
  }
  const projectOid = new ObjectId(projectId);
  const service = new ProjectService(auth.db, auth.orgId);
  const project = await service.getProject(projectOid);
  const isOwner = project ? projectOwnerId(project).equals(auth.actor.userId) : false;
  if (!project || (project.visibility === "private" && !isOwner)) {
    return jsonResponse({ error: "Project not found", code: "PROJECT_NOT_FOUND" }, 404);
  }
  return { auth, projectOid, service };
}

export async function PUT(context: APIContext): Promise<Response> {
  const resolved = await resolveProject(context);
  if (resolved instanceof Response) return resolved;
  const { auth, projectOid, service } = resolved;

  const body = await readJsonBody(context);
  if (body instanceof Response) return body;
  const templateId = parsePromptId(typeof body.templateId === "string" ? body.templateId : undefined);
  if (templateId instanceof Response) return templateId;
  const version = body.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return jsonResponse({ error: "version must be a positive integer", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    // Throws when the caller cannot read the prompt, it is another project's, or the version does not exist.
    const prompt = await promptService(auth.db, auth.orgId).getProjectVersion(templateId, version, projectOid, auth.actor);
    const project = await service.setPinnedPrompt(
      projectOid,
      { templateId, version },
      { headers: context.request.headers, actorId: auth.actor.userId },
    );
    return jsonResponse({ pinnedPrompt: project.pinnedPrompt, prompt });
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      return jsonResponse({ error: "Project not found", code: "PROJECT_NOT_FOUND" }, 404);
    }
    return promptErrorResponse(err);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const resolved = await resolveProject(context);
  if (resolved instanceof Response) return resolved;
  const { auth, projectOid, service } = resolved;
  try {
    await service.setPinnedPrompt(projectOid, null, {
      headers: context.request.headers,
      actorId: auth.actor.userId,
    });
    return jsonResponse({ pinnedPrompt: null });
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      return jsonResponse({ error: "Project not found", code: "PROJECT_NOT_FOUND" }, 404);
    }
    return promptErrorResponse(err);
  }
}
