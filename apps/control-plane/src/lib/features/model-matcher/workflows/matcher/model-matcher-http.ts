import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../db-config";
import {
  requireAuth,
  requirePermission,
  requireSuperadmin,
  resolveTenantContext,
} from "../../../../middleware";
import { InsufficientCreditsError } from "../../../billing/workflows/accounts/billing.schema";
import { ScoringProfileValidationError } from "../../../model-scoring/workflows/scoring/model-scoring.schema";
import { WorkloadProfileValidationError } from "../../../finops/workflows/portfolio/cost-projection.schema";
import { ModelMatcherBackendError } from "../../../../modules/model-matcher-backend-client";
import { PromptNotFoundError } from "../../../../modules/prompts/prompt.schema";
import {
  ModelMatcherFeatureDisabledError,
  ModelMatcherInvalidStateError,
  ModelMatcherLiveCategoryUnsupportedError,
  ModelMatcherNotFoundError,
} from "./model-matcher.schema";
import { ModelMatcherService } from "./model-matcher.service";
import type { PermissionKey } from "../../../../modules/rbac/rbac.schema";

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function trialErrorResponse(err: unknown): Response {
  if (err instanceof ModelMatcherFeatureDisabledError) {
    return jsonResponse({ error: err.message, code: "FEATURE_DISABLED" }, 403);
  }
  if (err instanceof ModelMatcherLiveCategoryUnsupportedError) {
    return jsonResponse(
      { error: err.message, code: "LIVE_CATEGORY_UNSUPPORTED" },
      400,
    );
  }
  if (err instanceof ModelMatcherNotFoundError || err instanceof PromptNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (
    err instanceof ModelMatcherInvalidStateError ||
    err instanceof ScoringProfileValidationError ||
    err instanceof WorkloadProfileValidationError
  ) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  }
  if (err instanceof InsufficientCreditsError) {
    return jsonResponse(
      {
        error: err.message,
        code: "INSUFFICIENT_CREDITS",
        balance: err.balance,
        required: err.required,
      },
      402,
    );
  }
  if (err instanceof ModelMatcherBackendError) {
    return jsonResponse(
      { error: err.message, code: err.code ?? "TRIAL_BACKEND_ERROR" },
      err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 503,
    );
  }
  console.error("[model-matcher]", err);
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

export async function withModelMatcherAuth(
  context: APIContext,
  permission: PermissionKey | null,
): Promise<
  | Response
  | {
      session: { user: { id: string } };
      orgId: ObjectId;
      db: ReturnType<typeof getMongoDb>;
      isSuperadmin: boolean;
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

  return { session, orgId, db, isSuperadmin };
}

export function parseObjectId(raw: string | undefined, label: string): ObjectId | Response {
  if (!raw || !ObjectId.isValid(raw)) {
    return jsonResponse({ error: `${label} is invalid`, code: "VALIDATION_ERROR" }, 400);
  }
  return new ObjectId(raw);
}

/** Tenant HTTP always follows the org flag. Platform jobs opt in separately. */
export function trialService(
  db: ReturnType<typeof getMongoDb>,
  orgId: ObjectId,
  _viewer?: { isSuperadmin?: boolean },
): ModelMatcherService {
  return new ModelMatcherService(db, orgId);
}
