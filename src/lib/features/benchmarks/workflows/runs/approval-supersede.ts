import { shownRecordName } from "../../../../decision-name";
import type { Db, Filter, ObjectId } from "mongodb";
import { GENERAL_SCENARIO_KEY, scenarioKey } from "../../../../find/approval-scope";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "./benchmark.schema";
import type { ApprovalReplacement, BenchmarkDriftWatchConfig } from "./benchmark-governance.schema";

/**
 * One current approval per project and scenario. Approving a model replaces the approvals that
 * stood before it in the same project and scenario: they keep their `approvedModel` (history) and
 * gain `supersededAt` / `supersededBy`. Drift watch moves with the approval so monitoring never stops.
 */

/** Mongo filter for records in this scenario. General matches records with no scenario. */
export function scenarioFilter(scenarioId: string | null | undefined): Filter<BenchmarkDocument> {
  const key = scenarioKey(scenarioId);
  if (key === GENERAL_SCENARIO_KEY) {
    return { $or: [{ scenarioId: { $exists: false } }, { scenarioId: null as unknown as string }, { scenarioId: "" }] };
  }
  return { scenarioId: key };
}

/** The record drift watch lives on for an approval: a run's definition, otherwise the record itself. */
export function watchTargetId(record: Pick<BenchmarkDocument, "_id" | "kind" | "definitionId">): ObjectId {
  return record.kind === "run" && record.definitionId ? record.definitionId : record._id;
}

/**
 * An approval is written to a run and its definition, and either can hold the watch: the results page
 * turns it on for the run, the benchmark page for the definition. They are one watch, so this finds
 * every record that has it on for the model `record` approved, the definition first.
 */
export async function findApprovalWatches(
  db: Db,
  orgId: ObjectId,
  record: Pick<BenchmarkDocument, "_id" | "definitionId" | "approvedModel">,
): Promise<BenchmarkDocument[]> {
  if (!record.approvedModel) return [];
  const definitionId = record.definitionId ?? record._id;
  const records = await db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).find({
    organizationId: orgId,
    $or: [{ _id: definitionId }, { definitionId }],
    "approvedModel.modelId": record.approvedModel.modelId,
    "approvedModel.supersededAt": { $exists: false },
    "driftWatch.enabled": true,
  }).toArray();
  return records.sort((a, b) => Number(b._id.equals(definitionId)) - Number(a._id.equals(definitionId)));
}

/** Records the new approval was written to (the record and its definition). They are never replaced. */
function ownIds(record: Pick<BenchmarkDocument, "_id" | "definitionId">): ObjectId[] {
  return record.definitionId ? [record._id, record.definitionId] : [record._id];
}

/** Current approvals in the same project and scenario as `record`, other than its own. */
export function currentApprovalsFilter(
  orgId: ObjectId,
  record: Pick<BenchmarkDocument, "_id" | "definitionId" | "projectId" | "scenarioId">,
): Filter<BenchmarkDocument> | null {
  if (!record.projectId) return null;
  return {
    organizationId: orgId,
    projectId: record.projectId,
    ...scenarioFilter(record.scenarioId),
    approvedModel: { $exists: true },
    "approvedModel.supersededAt": { $exists: false },
    _id: { $nin: ownIds(record) },
  };
}

/** The current approvals `record` would replace if approved now (for the reviewer's warning). */
export async function findApprovalsToReplace(
  db: Db,
  orgId: ObjectId,
  record: Pick<BenchmarkDocument, "_id" | "definitionId" | "projectId" | "scenarioId">,
): Promise<BenchmarkDocument[]> {
  const filter = currentApprovalsFilter(orgId, record);
  if (!filter) return [];
  return db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION).find(filter).toArray();
}

/**
 * The watch to carry to the new approval: the most recently enabled one among the replaced
 * records, or null when none was on. A decision record has no dataset, so it can't re-run.
 */
export function watchToCarry(
  replaced: Pick<BenchmarkDocument, "driftWatch">[],
  target: Pick<BenchmarkDocument, "kind" | "driftWatch">,
  actorId: ObjectId,
  now: Date,
): BenchmarkDriftWatchConfig | null {
  if (target.driftWatch?.enabled) return null;
  const source = replaced
    .map((record) => record.driftWatch)
    .filter((watch): watch is BenchmarkDriftWatchConfig => Boolean(watch?.enabled))
    .sort((a, b) => (b.enabledAt?.getTime() ?? 0) - (a.enabledAt?.getTime() ?? 0))[0];
  if (!source) return null;
  const config: BenchmarkDriftWatchConfig = { ...source, enabled: true, enabledAt: now, enabledBy: actorId };
  if (target.kind === "decision") config.functionalRecheck = false;
  return config;
}

export interface SupersedeResult {
  /** The approvals replaced, as they were before. */
  replaced: BenchmarkDocument[];
  /** Where drift watch moved to, when one was on. */
  movedWatchTo: ObjectId | null;
}

/** Marks the approvals `record` replaces and moves their drift watch to the new approval. */
export async function supersedePreviousApprovals(
  db: Db,
  orgId: ObjectId,
  record: BenchmarkDocument,
  replacement: ApprovalReplacement,
  now: Date,
): Promise<SupersedeResult> {
  const filter = currentApprovalsFilter(orgId, record);
  if (!filter) return { replaced: [], movedWatchTo: null };
  const collection = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
  const replaced = await collection.find(filter).toArray();
  if (replaced.length === 0) return { replaced, movedWatchTo: null };

  const ids = replaced.map((doc) => doc._id);
  await collection.updateMany(
    { _id: { $in: ids }, organizationId: orgId },
    { $set: { "approvedModel.supersededAt": now, "approvedModel.supersededBy": replacement, updatedAt: now } },
  );

  const targetId = watchTargetId(record);
  const target = targetId.equals(record._id) ? record : await collection.findOne({ _id: targetId, organizationId: orgId });
  const carried = target ? watchToCarry(replaced, target, replacement.approvedBy, now) : null;
  const watched = replaced.filter((doc) => doc.driftWatch?.enabled).map((doc) => doc._id);
  if (watched.length > 0) {
    await collection.updateMany(
      { _id: { $in: watched }, organizationId: orgId },
      { $unset: { driftWatch: "" }, $set: { updatedAt: now } },
    );
  }
  if (carried) {
    await collection.updateOne({ _id: targetId, organizationId: orgId }, { $set: { driftWatch: carried, updatedAt: now } });
  }
  return { replaced, movedWatchTo: carried ? targetId : null };
}

export interface ReplacedApprovalView {
  benchmarkId: string;
  name: string;
  modelName: string;
  approvedAt: string | null;
  watched: boolean;
}

/** Shown when no copy of an approval names its model. Never an id. */
const UNKNOWN_MODEL = "A model that is no longer listed";

/**
 * One line per approval that would be replaced. A definition and its run hold the same approval,
 * so copies with the same model and time are shown once, under the definition's name.
 */
export function describeReplacedApprovals(records: readonly BenchmarkDocument[]): ReplacedApprovalView[] {
  const views = new Map<string, ReplacedApprovalView>();
  const sorted = [...records].sort((a, b) => Number(b.kind === "definition") - Number(a.kind === "definition"));
  for (const record of sorted) {
    const approved = record.approvedModel;
    if (!approved) continue;
    const at = approved.approvedAt ?? approved.acceptedAt;
    const key = `${approved.modelId}:${at?.getTime() ?? 0}`;
    const known =
      approved.withoutBenchmark?.modelName ??
      record.recommendations?.recommendations.find((entry) => entry.modelId === approved.modelId)?.modelName ??
      record.modelSnapshots?.find((model) => model.modelId === approved.modelId)?.displayName;
    const existing = views.get(key);
    if (existing) {
      // Only the run knows the name; its definition comes first.
      if (known && existing.modelName === UNKNOWN_MODEL) existing.modelName = known;
      existing.watched ||= Boolean(record.driftWatch?.enabled);
      continue;
    }
    views.set(key, {
      benchmarkId: record._id.toString(),
      name: shownRecordName(record.name),
      modelName: known ?? UNKNOWN_MODEL,
      approvedAt: at?.toISOString() ?? null,
      watched: Boolean(record.driftWatch?.enabled),
    });
  }
  return [...views.values()];
}
