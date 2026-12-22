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
import { PromptNotFoundError } from "../../../../modules/prompts/prompt.schema";
import { BenchmarkScenarioNotFoundError } from "../../../../modules/benchmark-scenarios/benchmark-scenario.schema";
import { modelRefusal } from "../../../../modules/model-access/model-refusal";
import {
  QuickCompareFeatureDisabledError,
  QuickCompareInvalidStateError,
  QuickCompareLiveCategoryUnsupportedError,
  QuickCompareNotFoundError,
} from "./quick-compare.schema";
import { QuickCompareService, serializeQuickCompare } from "./quick-compare.service";
import type { QuickCompareDocument } from "./quick-compare.schema";
import { withPromptProvenance } from "../../../../modules/prompts/prompt-http";
import type { PermissionKey } from "../../../../modules/rbac/rbac.schema";
import { logger } from "../../../../shared/logger";

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function trialErrorResponse(err: unknown): Response {
  if (err instanceof QuickCompareFeatureDisabledError) {
    return jsonResponse({ error: err.message, code: "FEATURE_DISABLED" }, 403);
  }
  if (err instanceof QuickCompareLiveCategoryUnsupportedError) {
    return jsonResponse(
      { error: err.message, code: "LIVE_CATEGORY_UNSUPPORTED" },
      400,
    );
  }
  const refusal = modelRefusal(err);
  if (refusal) return jsonResponse(refusal, 400);
  if (err instanceof QuickCompareNotFoundError || err instanceof PromptNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (
    err instanceof QuickCompareInvalidStateError ||
    err instanceof BenchmarkScenarioNotFoundError ||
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
  logger.error({ err }, "[quick-compare] request failed");
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

export async function withQuickCompareAuth(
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
): QuickCompareService {
  return new QuickCompareService(db, orgId);
}

/** A match as its pages see it. The GET route and the events stream send the same payload. */
export async function quickCompareView(
  auth: { db: ReturnType<typeof getMongoDb>; orgId: ObjectId; session: { user: { id: string } } },
  headers: Headers,
  trial: QuickCompareDocument,
): Promise<Record<string, unknown>> {
  return withPromptProvenance(auth.db, auth.orgId, auth.session.user.id, headers, serializeQuickCompare(trial));
}

/** `attachmentFileIds` from a request body. null removes every file; undefined means the field was absent. */
export function readAttachmentFileIds(body: Record<string, unknown>): string[] | null | undefined {
  if (body.attachmentFileIds === null) return null;
  if (!Array.isArray(body.attachmentFileIds)) return undefined;
  return body.attachmentFileIds.filter((id): id is string => typeof id === "string").map((id) => id.trim()).filter(Boolean);
}
