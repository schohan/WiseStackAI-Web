import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../db-config";
import { requireAuth, resolveTenantContext } from "../../../../middleware";
import { permissionKeysForUser, requirePermission } from "../../../../middleware/rbac";
import { InsufficientCreditsError } from "../../../billing/workflows/accounts/billing.schema";
import { findAccessibleProject } from "../../../../modules/projects/project-access";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import { getDriftAccess } from "../watch/drift-access";
import { DriftRepository } from "../watch/drift.repository";
import { DEFAULT_DRIFT_SCHEDULE, type DriftAlertDocument, type DriftConfigDocument } from "../watch/drift.schema";
import { getRunLimit } from "../../../../modules/run-limits/run-limits";
import type { RunLimit } from "../../../../run-frequency";
import type { DriftScheduleView } from "../../../../drift-schedule";
import { PromptWatchError, type PromptWatchDocument } from "./prompt-watch.schema";
import { PROMPT_CHECK_CREDITS } from "./prompt-watch.service";
import { logger } from "../../../../shared/logger";

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

export interface PromptWatchAccess {
  featureEnabled: boolean;
  canView: boolean;
  canConfigure: boolean;
  creditsPerCheck: number;
  /** Turn an approved model's watch on or off. */
  canConfigureApproved: boolean;
  /** Acknowledge or dismiss an approved model's alert. */
  canSettleAlerts: boolean;
  /** Change the organization's drift schedule. */
  canEditSchedule: boolean;
  /** The fastest an answer check may repeat, and who set that. */
  limit: RunLimit;
  /** What an answer check with no frequency of its own follows. */
  orgSchedule: DriftConfigDocument["schedule"];
}

/**
 * Signs in the caller, resolves the org, and reads what they may do with model choice watches.
 * `need` refuses a caller without that permission (403), or an org with drift monitoring off.
 */
export async function withPromptWatchAuth(context: APIContext, need: "view" | "configure") {
  const session = await requireAuth(context.request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, context.params, session);
  if (orgId instanceof Response) return orgId;
  // requirePermission also holds an API-key session to its grants; the key set below only shapes the UI.
  const denied = await requirePermission(db, session.user.id, orgId, need === "configure" ? "quickCompare.run" : "drift.view");
  if (denied instanceof Response) return denied;
  const keys = await permissionKeysForUser(db, session.user.id, orgId);
  const [drift, limit, config] = await Promise.all([
    getDriftAccess(db, orgId),
    getRunLimit(db, orgId, "comparisonWatch"),
    new DriftRepository(db, orgId).findConfig(),
  ]);
  const access: PromptWatchAccess = {
    featureEnabled: drift.featureEnabled,
    canView: keys.has("drift.view"),
    canConfigure: keys.has("quickCompare.run"),
    creditsPerCheck: PROMPT_CHECK_CREDITS,
    canConfigureApproved: keys.has("benchmark.run"),
    canSettleAlerts: keys.has("drift.configure"),
    canEditSchedule: keys.has("org.manage"),
    limit,
    orgSchedule: config?.schedule ?? DEFAULT_DRIFT_SCHEDULE,
  };
  if (!access.featureEnabled) {
    return jsonResponse({ error: "Drift monitoring is not enabled for this organization", code: "FEATURE_DISABLED" }, 403);
  }
  return { session, db, orgId, access, actorId: new ObjectId(session.user.id) };
}

/** The comparison, when it exists and sits in a project the caller can open; otherwise a 404. */
export async function comparisonForCaller(
  db: ReturnType<typeof getMongoDb>,
  orgId: ObjectId,
  actorId: ObjectId,
  rawId: string | undefined,
): Promise<QuickCompareDocument | Response> {
  const notFound = jsonResponse({ error: "Comparison not found", code: "NOT_FOUND" }, 404);
  if (!rawId || !ObjectId.isValid(rawId)) return notFound;
  const trial = await db
    .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
    .findOne({ _id: new ObjectId(rawId), organizationId: orgId });
  if (!trial || !(await findAccessibleProject(db, orgId, actorId, trial.projectId))) return notFound;
  return trial;
}

/** When the organization's drift checks run; null until it turns its first watch on. */
export async function driftScheduleView(db: ReturnType<typeof getMongoDb>, orgId: ObjectId): Promise<DriftScheduleView | null> {
  const config = await new DriftRepository(db, orgId).findConfig();
  return config
    ? {
        paused: !config.enabled,
        schedule: config.schedule,
        lastRunAt: config.lastScheduledScanAt?.toISOString() ?? null,
        since: config.createdAt.toISOString(),
      }
    : null;
}

/** A watch as the API returns it: ids as strings, without the cached embedding. */
export function serializePromptWatch(watch: PromptWatchDocument, alert?: DriftAlertDocument | null) {
  const { embedding: _embedding, ...baseline } = watch.baseline;
  return {
    id: watch._id.toString(),
    projectId: watch.projectId.toString(),
    quickCompareId: watch.quickCompareId.toString(),
    choiceName: watch.choiceName,
    model: watch.model,
    baseline: { ...baseline, capturedAt: baseline.capturedAt.toISOString() },
    similarityThreshold: watch.similarityThreshold,
    enabled: watch.enabled,
    frequency: watch.frequency ?? null,
    lastScheduledAt: watch.lastScheduledAt?.toISOString() ?? null,
    lastCheck: watch.lastCheck
      ? {
          id: watch.lastCheck.id,
          status: watch.lastCheck.status,
          trigger: watch.lastCheck.trigger,
          queuedAt: watch.lastCheck.queuedAt.toISOString(),
          finishedAt: watch.lastCheck.finishedAt?.toISOString() ?? null,
          creditsCharged: watch.lastCheck.creditsCharged,
          text: watch.lastCheck.text ?? null,
          similarity: watch.lastCheck.similarity ?? null,
          errorMessage: watch.lastCheck.errorMessage ?? null,
          refunded: watch.lastCheck.refunded === true,
          acceptedAt: watch.lastCheck.acceptedAt?.toISOString() ?? null,
        }
      : null,
    newModels: watch.newModels
      ? {
          enabled: watch.newModels.enabled,
          since: watch.newModels.since.toISOString(),
          lastScanAt: watch.newModels.lastScanAt?.toISOString() ?? null,
          found: watch.newModels.found.map((row) => ({ ...row, foundAt: row.foundAt.toISOString() })),
        }
      : null,
    openAlert: alert
      ? {
          id: alert._id.toString(),
          status: alert.status,
          message: alert.message,
          detectedAt: alert.detectedAt.toISOString(),
          outputComparison: alert.outputComparison ?? null,
        }
      : null,
    updatedAt: watch.updatedAt.toISOString(),
  };
}

export type SerializedPromptWatch = ReturnType<typeof serializePromptWatch>;

export function promptWatchErrorResponse(err: unknown): Response {
  if (err instanceof PromptWatchError) {
    const status = err.code === "NOT_FOUND" ? 404 : err.code === "CONFLICT" ? 409 : err.code === "FEATURE_DISABLED" ? 403 : 400;
    return jsonResponse({ error: err.message, code: err.code }, status);
  }
  if (err instanceof InsufficientCreditsError) {
    return jsonResponse({ error: "Not enough credits for this check.", code: "INSUFFICIENT_CREDITS" }, 402);
  }
  logger.error({ err }, "[prompt-watch] request failed");
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}
