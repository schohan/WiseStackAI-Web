import { type Db, type Filter, ObjectId } from "mongodb";
import { suspendedOrgIds } from "../../../../modules/organization/org-suspension";
import { modelRefusal } from "../../../../modules/model-access/model-refusal";
import { pausedProjectIds } from "../../../../modules/projects/project-activity";
import { getRunLimit } from "../../../../modules/run-limits/run-limits";
import { frequencyMs, RUN_FREQUENCIES, strictest, type RunFrequency } from "../../../../run-frequency";
import { logger } from "../../../../shared/logger";
import { CreditLimitReachedError, InsufficientCreditsError } from "../../../billing/workflows/accounts/billing.schema";
import { isBenchmarksEnabled } from "./benchmark-access";
import { benchmarkRunClientError } from "./benchmark-run-error";
import {
  BENCHMARKS_COLLECTION,
  BenchmarkInvalidStateError,
  BenchmarkLimitError,
  type BenchmarkDocument,
} from "./benchmark.schema";
import { BenchmarkService } from "./benchmark.service";

export interface BenchmarkScheduleResult {
  started: number;
  failed: number;
}

/** Most runs started for one organization in a pass; the rest wait for the next one. */
const MAX_PER_PASS = 50;

/** `schedule.since` is on every schedule, and is what the partial index covers. */
const SCHEDULED: Filter<BenchmarkDocument> = { "schedule.since": { $exists: true } };

/**
 * Starts the due repeat runs of every organization. Maintenance calls this every few minutes. A
 * suspended organization is passed over, and one organization's failure doesn't stop the others.
 */
export async function runDueBenchmarks(db: Db, now = new Date()): Promise<BenchmarkScheduleResult> {
  const total: BenchmarkScheduleResult = { started: 0, failed: 0 };
  const orgIds = await db
    .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
    .distinct("organizationId", SCHEDULED);
  const suspended = await suspendedOrgIds(db, orgIds);
  for (const orgId of orgIds) {
    if (suspended.has(orgId.toString())) continue;
    try {
      const result = await startDueBenchmarks(db, orgId, now);
      total.started += result.started;
      total.failed += result.failed;
    } catch (err) {
      logger.error({ err, orgId: orgId.toString() }, "scheduled benchmarks failed");
    }
  }
  return total;
}

/**
 * Starts one organization's due benchmarks, longest-waiting first. Each repeats at its own frequency,
 * held back by the run limit as it is now. Drafts, archived benchmarks and archived projects don't
 * run, and a benchmark with a run in progress waits for it. A run that can't start (credits, a model
 * no longer allowed) leaves its reason on the schedule and is tried again one interval later.
 */
export async function startDueBenchmarks(db: Db, organizationId: ObjectId, now = new Date()): Promise<BenchmarkScheduleResult> {
  const result: BenchmarkScheduleResult = { started: 0, failed: 0 };
  if (!(await isBenchmarksEnabled(db, organizationId))) return result;
  const limit = (await getRunLimit(db, organizationId, "benchmark")).fastest;
  const due = (chosen: RunFrequency): Filter<BenchmarkDocument> => {
    const before = new Date(now.getTime() - frequencyMs(strictest(chosen, limit)));
    return {
      "schedule.frequency": chosen,
      $or: [
        { "schedule.lastRunAt": { $lte: before } },
        { "schedule.lastRunAt": { $exists: false }, "schedule.since": { $lte: before } },
      ],
    };
  };

  const col = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
  const waiting = await col
    .find({
      organizationId,
      ...SCHEDULED,
      kind: "definition",
      status: "active",
      $or: RUN_FREQUENCIES.map((row) => due(row.id)),
    })
    .sort({ "schedule.lastRunAt": 1 })
    .toArray();
  const paused = await pausedProjectIds(db, organizationId, waiting.map((row) => row.projectId));
  const running = new Set(
    (
      await col.distinct("definitionId", {
        organizationId,
        definitionId: { $in: waiting.map((row) => row._id) },
        status: { $in: ["queued", "running"] },
      })
    ).map(String),
  );
  const ready = waiting
    .filter((row) => !(row.projectId && paused.has(row.projectId.toString())) && !running.has(row._id.toString()))
    .slice(0, MAX_PER_PASS);

  const service = new BenchmarkService(db, organizationId);
  for (const { _id } of ready) {
    // Taken only while still due, so two passes can't both start (and charge for) the same run.
    const taken = await col.findOneAndUpdate(
      { _id, organizationId, status: "active", $or: RUN_FREQUENCIES.map((row) => due(row.id)) },
      { $set: { "schedule.lastRunAt": now } },
      { returnDocument: "after" },
    );
    if (!taken?.schedule) continue;
    try {
      await service.createRunForDefinition(
        _id,
        { trigger: "scheduled", idempotencyKey: `schedule-${now.getTime()}` },
        { actorId: taken.schedule.setBy, headers: new Headers() },
      );
      result.started += 1;
      await col.updateOne({ _id, organizationId }, { $unset: { "schedule.problem": "" } });
    } catch (err) {
      result.failed += 1;
      logger.warn({ err, orgId: organizationId.toString(), benchmarkId: _id.toString() }, "scheduled benchmark run didn't start");
      await col.updateOne(
        { _id, organizationId, ...SCHEDULED },
        { $set: { "schedule.problem": startProblem(err) } },
      );
    }
  }
  return result;
}

/** Why a run couldn't start, in words its owner can act on. */
function startProblem(err: unknown): string {
  if (err instanceof CreditLimitReachedError) {
    const { usage, required } = err;
    const whose = usage.scope === "person" ? "the person who set this schedule" : `the project "${usage.projectName}"`;
    return `Monthly credit limit reached: a run needs ${required.toLocaleString("en")} and ${whose} has ${usage.left.toLocaleString("en")} of ${usage.limit.toLocaleString("en")} left. The next scheduled run tries again.`;
  }
  if (err instanceof InsufficientCreditsError) {
    return `Not enough credits: a run needs ${err.required.toLocaleString("en")} and there were ${err.balance.toLocaleString("en")}.`;
  }
  const refusal = modelRefusal(err);
  if (refusal) return refusal.error;
  if (err instanceof BenchmarkInvalidStateError || err instanceof BenchmarkLimitError) return err.message;
  return benchmarkRunClientError(err).body.error;
}
