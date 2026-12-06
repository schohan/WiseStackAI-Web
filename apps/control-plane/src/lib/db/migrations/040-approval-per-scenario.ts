import { type Db, ObjectId } from "mongodb";
import { scenarioKey } from "../../find/approval-scope.js";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import { watchTargetId, watchToCarry } from "../../features/benchmarks/workflows/runs/approval-supersede.js";
import { QUICK_COMPARES_COLLECTION } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema.js";
import { DRIFT_ALERTS_COLLECTION } from "../../features/drift/workflows/watch/drift.schema.js";
import type { Migration } from "../migration-runner.js";

type ApprovalRecord = Pick<BenchmarkDocument, "_id" | "kind" | "definitionId" | "projectId" | "scenarioId" | "approvedModel" | "driftWatch">;

function approvedTime(record: ApprovalRecord): number {
  const approved = record.approvedModel;
  return (approved?.approvedAt ?? approved?.acceptedAt)?.getTime() ?? 0;
}

/**
 * For one project and scenario, the approval that stands (the newest) and the records it replaces.
 * A definition holds a copy of its run's approval, so records with the winner's model and time are
 * the same approval and stay current. On a tie, a run or decision record wins over a definition.
 */
export function splitCurrentApproval<T extends ApprovalRecord>(records: readonly T[]): { current: T | null; replaced: T[] } {
  if (records.length === 0) return { current: null, replaced: [] };
  const sorted = [...records].sort(
    (a, b) => approvedTime(b) - approvedTime(a) || Number(a.kind === "definition") - Number(b.kind === "definition"),
  );
  const current = sorted[0];
  const sameApproval = (record: T) =>
    record._id.equals(current._id) ||
    (current.definitionId?.equals(record._id) ?? false) ||
    (record.approvedModel?.modelId === current.approvedModel?.modelId && approvedTime(record) === approvedTime(current));
  return { current, replaced: sorted.filter((record) => !sameApproval(record)) };
}

/**
 * Phase 4: one current approval per project and scenario.
 * 1. Decisions made without a benchmark take their Quick Compare's scenario.
 * 2. In each project and scenario, older approvals are marked replaced by the newest, and a drift
 *    watch on a replaced approval moves to the current one.
 * 3. Drift alerts take the scenario of the benchmark they watch.
 */
export const migration040ApprovalPerScenario: Migration = {
  name: "approval-per-scenario",
  version: 40,
  async up(db: Db): Promise<void> {
    const benchmarks = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
    const quickCompares = db.collection<{ _id: ObjectId; scenarioId?: string | null }>(QUICK_COMPARES_COLLECTION);

    const decisions = await benchmarks
      .find({ kind: "decision", scenarioId: { $exists: false }, "sourceMatch.matchId": { $exists: true } })
      .project<{ _id: ObjectId; sourceMatch?: { matchId: string } }>({ sourceMatch: 1 })
      .toArray();
    for (const decision of decisions) {
      const matchId = decision.sourceMatch?.matchId;
      if (!matchId || !ObjectId.isValid(matchId)) continue;
      const match = await quickCompares.findOne({ _id: new ObjectId(matchId) }, { projection: { scenarioId: 1 } });
      if (match?.scenarioId) await benchmarks.updateOne({ _id: decision._id }, { $set: { scenarioId: match.scenarioId } });
    }

    const approvals = await benchmarks
      .find({ projectId: { $exists: true }, approvedModel: { $exists: true }, "approvedModel.supersededAt": { $exists: false } })
      .project<ApprovalRecord & { organizationId: ObjectId }>({
        organizationId: 1, kind: 1, definitionId: 1, projectId: 1, scenarioId: 1, approvedModel: 1, driftWatch: 1,
      })
      .toArray();
    const groups = new Map<string, (ApprovalRecord & { organizationId: ObjectId })[]>();
    for (const record of approvals) {
      const key = `${record.organizationId}:${record.projectId}:${scenarioKey(record.scenarioId)}`;
      groups.set(key, [...(groups.get(key) ?? []), record]);
    }

    const now = new Date();
    for (const records of groups.values()) {
      const { current, replaced } = splitCurrentApproval(records);
      if (!current?.approvedModel || replaced.length === 0) continue;
      const approvedBy = current.approvedModel.approvedBy ?? current.approvedModel.acceptedBy;
      // The definition copy points at its run when one shares the approval.
      const madeOn = records.find(
        (record) => record.kind === "run" && record.definitionId?.equals(current._id) && approvedTime(record) === approvedTime(current),
      ) ?? current;
      await benchmarks.updateMany(
        { _id: { $in: replaced.map((record) => record._id) } },
        {
          $set: {
            "approvedModel.supersededAt": now,
            "approvedModel.supersededBy": { benchmarkId: madeOn._id.toString(), modelId: current.approvedModel.modelId, approvedBy },
            updatedAt: now,
          },
        },
      );
      const targetId = watchTargetId(madeOn);
      const target = records.find((record) => record._id.equals(targetId)) ?? (await benchmarks.findOne({ _id: targetId }));
      const carried = target ? watchToCarry(replaced, target, approvedBy, now) : null;
      const watched = replaced.filter((record) => record.driftWatch?.enabled).map((record) => record._id);
      if (watched.length > 0) {
        await benchmarks.updateMany({ _id: { $in: watched } }, { $unset: { driftWatch: "" }, $set: { updatedAt: now } });
      }
      if (carried) await benchmarks.updateOne({ _id: targetId }, { $set: { driftWatch: carried, updatedAt: now } });
    }

    // Alerts name the scenario of the approval they watch.
    const alerts = db.collection<{ _id: ObjectId; benchmarkId: ObjectId; scenarioId?: string }>(DRIFT_ALERTS_COLLECTION);
    const unlabelled = await alerts.find({ scenarioId: { $exists: false } }, { projection: { benchmarkId: 1 } }).toArray();
    const scenarioOf = new Map<string, string | null>();
    for (const alert of unlabelled) {
      const key = alert.benchmarkId.toString();
      if (!scenarioOf.has(key)) {
        const watched = await benchmarks.findOne({ _id: alert.benchmarkId }, { projection: { scenarioId: 1 } });
        scenarioOf.set(key, watched?.scenarioId || null);
      }
      const scenarioId = scenarioOf.get(key);
      if (scenarioId) await alerts.updateOne({ _id: alert._id }, { $set: { scenarioId } });
    }

    await benchmarks.createIndex({ organizationId: 1, projectId: 1, scenarioId: 1, "approvedModel.supersededAt": 1 });
  },
};
