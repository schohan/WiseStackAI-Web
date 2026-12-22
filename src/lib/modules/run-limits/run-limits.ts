import type { Db, ObjectId } from "mongodb";
import {
  DEFAULT_PLATFORM_LIMITS,
  effectiveLimit,
  frequencyWords,
  isFasterThan,
  isRunFrequency,
  limitNote,
  RUN_FREQUENCIES,
  RUN_LIMIT_KINDS,
  type OrgRunLimits,
  type RunFrequency,
  type RunLimit,
  type RunLimitKind,
  type RunLimits,
} from "../../run-frequency";
import { createAuditEntry } from "../audit/audit.helper";
import { AuditLogRepository } from "../audit/audit.repository";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";
import { SystemConfigService } from "../system-config/system-config.service";

/**
 * The fastest that scheduled work may repeat, at two levels: the platform's, set by a superadmin
 * (`systemConfig` key `runLimits`), and the organization's, set by an org admin
 * (`organizations.settings.governance.runLimits`). The strictest one applies. It is worked out on
 * every save and every scheduler pass, never copied onto a schedule, so tightening a limit also
 * holds back schedules saved before it.
 */
export const RUN_LIMITS_CONFIG_KEY = "runLimits";

export class RunLimitError extends Error {
  constructor(
    message: string,
    readonly code: "VALIDATION_ERROR" | "FASTER_THAN_LIMIT",
  ) {
    super(message);
    this.name = "RunLimitError";
  }
}

interface LimitContext {
  actorId: ObjectId;
  headers: Headers;
}

const KIND_WORDS: Record<RunLimitKind, string> = {
  comparisonWatch: "comparison watches",
  benchmark: "benchmarks",
};

/** The platform's limits. A missing or unreadable value falls back to the default. */
export async function getPlatformRunLimits(db: Db): Promise<RunLimits> {
  const stored = (await new SystemConfigService(db).getConfig(RUN_LIMITS_CONFIG_KEY, "global")) as Partial<
    Record<RunLimitKind, unknown>
  > | null;
  const read = (kind: RunLimitKind) => {
    const value = stored?.[kind];
    return isRunFrequency(value) ? value : DEFAULT_PLATFORM_LIMITS[kind];
  };
  return { comparisonWatch: read("comparisonWatch"), benchmark: read("benchmark") };
}

/** The organization's own limits as saved, which may since have become looser than the platform's. */
export async function getOrgRunLimits(db: Db, orgId: ObjectId): Promise<OrgRunLimits> {
  const org = await db
    .collection<{ _id: ObjectId; settings?: { governance?: { runLimits?: Partial<Record<RunLimitKind, unknown>> } } }>(
      ORGANIZATIONS_COLLECTION,
    )
    .findOne({ _id: orgId }, { projection: { "settings.governance.runLimits": 1 } });
  const stored = org?.settings?.governance?.runLimits;
  const read = (kind: RunLimitKind) => {
    const value = stored?.[kind];
    return isRunFrequency(value) ? value : null;
  };
  return { comparisonWatch: read("comparisonWatch"), benchmark: read("benchmark") };
}

/** The limit in force for an organization's scheduled work of one kind. */
export async function getRunLimit(db: Db, orgId: ObjectId, kind: RunLimitKind): Promise<RunLimit> {
  const [platform, org] = await Promise.all([getPlatformRunLimits(db), getOrgRunLimits(db, orgId)]);
  return effectiveLimit(platform[kind], org[kind]);
}

/** A frequency from a request body, refused when it isn't one we know or is faster than the limit. */
export function requireAllowedFrequency(value: unknown, limit: RunLimit): RunFrequency {
  const frequency = requireFrequency(value, "frequency");
  if (isFasterThan(frequency, limit.fastest)) {
    throw new RunLimitError(`${limitNote(limit)} Choose that or slower.`, "FASTER_THAN_LIMIT");
  }
  return frequency;
}

function requireFrequency(value: unknown, name: string): RunFrequency {
  if (!isRunFrequency(value)) {
    throw new RunLimitError(
      `${name} must be one of: ${RUN_FREQUENCIES.map((row) => row.id).join(", ")}`,
      "VALIDATION_ERROR",
    );
  }
  return value;
}

export async function savePlatformRunLimits(
  db: Db,
  body: Record<string, unknown>,
  ctx: LimitContext,
): Promise<RunLimits> {
  const value: RunLimits = {
    comparisonWatch: requireFrequency(body.comparisonWatch, "comparisonWatch"),
    benchmark: requireFrequency(body.benchmark, "benchmark"),
  };
  await new SystemConfigService(db).setConfig(
    {
      key: RUN_LIMITS_CONFIG_KEY,
      value,
      valueType: "json",
      scope: "global",
      description: "Fastest that comparison watches and scheduled benchmarks may repeat, in every organization",
    },
    ctx,
  );
  return value;
}

/** Saves an organization's limits. One looser than the platform's is refused; null follows the platform. */
export async function saveOrgRunLimits(
  db: Db,
  orgId: ObjectId,
  body: Record<string, unknown>,
  ctx: LimitContext,
): Promise<OrgRunLimits> {
  const [platform, before] = await Promise.all([getPlatformRunLimits(db), getOrgRunLimits(db, orgId)]);
  const after: OrgRunLimits = { comparisonWatch: null, benchmark: null };
  for (const kind of RUN_LIMIT_KINDS) {
    if (body[kind] === null) continue;
    const limit = requireFrequency(body[kind], kind);
    if (isFasterThan(limit, platform[kind])) {
      throw new RunLimitError(
        `The fastest the platform allows for ${KIND_WORDS[kind]} is ${frequencyWords(platform[kind])}. Choose that or slower.`,
        "FASTER_THAN_LIMIT",
      );
    }
    after[kind] = limit;
  }
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne({ _id: orgId }, { $set: { "settings.governance.runLimits": after, updatedAt: new Date() } });
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "org.run_limits_update",
      resourceType: "organization",
      resourceId: orgId,
      before: { ...before },
      after: { ...after },
      headers: ctx.headers,
    }),
  );
  return after;
}
