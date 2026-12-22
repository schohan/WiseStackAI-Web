import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../db-config";
import {
  requireAuth,
  requirePermission,
  requireSuperadmin,
  resolveTenantContext,
} from "../../middleware";
import { getPermissionsForUserInOrg } from "../../middleware/rbac";
import { hasPermission } from "../../permissions";
import { PromptTemplateService } from "./prompt.service";
import {
  PromptForbiddenError,
  PromptNameConflictError,
  PromptNotFoundError,
  PromptPinnedError,
  PromptValidationError,
  PromptVersionConflictError,
  PromptVersionNotFoundError,
  type PromptActor,
} from "./prompt.schema";
import { logger } from "../../shared/logger";

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function promptErrorResponse(err: unknown): Response {
  if (err instanceof PromptNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (err instanceof PromptForbiddenError) {
    return jsonResponse({ error: err.message, code: "FORBIDDEN" }, 403);
  }
  if (err instanceof PromptNameConflictError) {
    return jsonResponse({ error: err.message, code: "NAME_CONFLICT" }, 409);
  }
  if (err instanceof PromptValidationError) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  }
  if (err instanceof PromptVersionNotFoundError) {
    return jsonResponse({ error: err.message, code: "VERSION_NOT_FOUND" }, 404);
  }
  if (err instanceof PromptVersionConflictError) {
    return jsonResponse({ error: err.message, code: "VERSION_CONFLICT", currentVersion: err.currentVersion }, 409);
  }
  if (err instanceof PromptPinnedError) {
    return jsonResponse({ error: err.message, code: "PROMPT_PINNED" }, 409);
  }
  logger.error({ err }, "[prompt-templates] request failed");
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

export async function withPromptAuth(
  context: APIContext,
  permission: "prompt.read" | "prompt.create" | "prompt.update" | "prompt.delete" | null,
): Promise<
  | Response
  | {
      session: { user: { id: string } };
      orgId: ObjectId;
      db: ReturnType<typeof getMongoDb>;
      actor: PromptActor;
    }
> {
  const session = await requireAuth(context.request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, context.params, session);
  if (orgId instanceof Response) return orgId;

  if (permission) {
    const permCheck = await requirePermission(db, session.user.id, orgId, permission);
    if (permCheck instanceof Response) return permCheck;
  }

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  const isSuperadmin = !(superadminCheck instanceof Response);
  const permissionKeys = isSuperadmin
    ? []
    : await getPermissionsForUserInOrg(db, session.user.id, orgId);
  const canManageOrg = isSuperadmin || hasPermission({ permissionKeys }, "org.manage");

  return {
    session,
    orgId,
    db,
    actor: {
      userId: new ObjectId(session.user.id),
      canManageOrg,
      headers: context.request.headers,
    },
  };
}

export function promptService(db: ReturnType<typeof getMongoDb>, orgId: ObjectId): PromptTemplateService {
  return new PromptTemplateService(db, orgId);
}

export async function readJsonBody(context: APIContext): Promise<Record<string, unknown> | Response> {
  try {
    return (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
}

export function parsePromptId(raw: string | undefined): ObjectId | Response {
  if (!raw || !ObjectId.isValid(raw)) {
    return jsonResponse({ error: "promptId is invalid", code: "VALIDATION_ERROR" }, 400);
  }
  return new ObjectId(raw);
}

export async function loadPromptActor(
  db: ReturnType<typeof getMongoDb>,
  orgId: ObjectId,
  userId: string,
  headers?: Headers,
): Promise<PromptActor> {
  const superadminCheck = await requireSuperadmin(db, userId);
  const isSuperadmin = !(superadminCheck instanceof Response);
  const permissionKeys = isSuperadmin ? [] : await getPermissionsForUserInOrg(db, userId, orgId);
  return {
    userId: new ObjectId(userId),
    canManageOrg: isSuperadmin || hasPermission({ permissionKeys }, "org.manage"),
    headers,
  };
}

export async function withPromptProvenance(
  db: ReturnType<typeof getMongoDb>,
  orgId: ObjectId,
  userId: string,
  headers: Headers,
  record: object,
): Promise<Record<string, unknown>> {
  const source = record as Record<string, unknown>;
  const rawId = source.promptTemplateId;
  if (typeof rawId !== "string" || !ObjectId.isValid(rawId)) return source;
  const actor = await loadPromptActor(db, orgId, userId, headers);
  const promptProvenance = await promptService(db, orgId).provenanceLine(
    new ObjectId(rawId),
    source.promptTemplateEdited === true,
    actor,
  );
  return { ...source, promptProvenance };
}
