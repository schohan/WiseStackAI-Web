import type { Db } from "mongodb";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema.js";
import { BENCHMARK_RESULTS_COLLECTION, BENCHMARKS_COLLECTION, type BenchmarkDocument } from "../../features/benchmarks/workflows/runs/benchmark.schema.js";
import { DRIFT_PROMPT_WATCHES_COLLECTION } from "../../features/drift/workflows/prompt-check/prompt-watch.schema.js";
import { DRIFT_ALERTS_COLLECTION } from "../../features/drift/workflows/watch/drift.schema.js";
import type { Migration } from "../migration-runner.js";

const NEGATIVE = { $lt: 0 };

/**
 * Clears costs worked out from a router's -1 price ("price varies"), which made the router look
 * cheaper than free. The registry keeps its negative prices; only figures derived from them change:
 *
 * - run results: the cost becomes null (unknown);
 * - run picks: "Lowest cost" and "Best value" given to such a model are removed, unless the pick is
 *   the one selected or approved, which keeps its place and loses the figure;
 * - new model alerts and watches: a router was reported as costing no more than the chosen model. It
 *   leaves the watch's list, and an unread alert that named only routers is dismissed;
 * - credit lines: the negative token rate goes (the credits charged never depended on it).
 */
export const migration049UnknownCosts: Migration = {
  name: "unknown-costs",
  version: 49,
  async up(db: Db): Promise<void> {
    await db.collection(BENCHMARK_RESULTS_COLLECTION).updateMany({ "metadata.cost": NEGATIVE }, { $set: { "metadata.cost": null } });

    const benchmarks = db.collection<BenchmarkDocument>(BENCHMARKS_COLLECTION);
    const runs = benchmarks.find(
      { "recommendations.recommendations.observedTestRunCostUsd": NEGATIVE },
      { projection: { recommendations: 1, approvedModel: 1 } },
    );
    for await (const run of runs) {
      const inUse = new Set([run.approvedModel?.tier, run.recommendations?.selectedTier]);
      const picks = run.recommendations!.recommendations.flatMap((pick) => {
        if ((pick.observedTestRunCostUsd ?? 0) >= 0) return [pick];
        if (pick.tier !== "performance" && !inUse.has(pick.tier)) return [];
        const { observedTestRunCostUsd: _cost, observedTestRunEconomics: _economics, ...rest } = pick;
        return [rest];
      });
      await benchmarks.updateOne({ _id: run._id }, { $set: { "recommendations.recommendations": picks } });
    }

    const alerts = db.collection(DRIFT_ALERTS_COLLECTION);
    // An alert that listed only routers has nothing left to say.
    await alerts.updateMany(
      { type: "new_model", status: "new", "newModels.price": NEGATIVE, newModels: { $not: { $elemMatch: { price: { $not: NEGATIVE } } } } },
      { $set: { status: "dismissed", updatedAt: new Date() } },
    );
    await alerts.updateMany({ "newModels.price": NEGATIVE }, { $set: { "newModels.$[router].price": null } }, { arrayFilters: [{ "router.price": NEGATIVE }] });

    const watches = db.collection<{ newModels?: { found: { price: number | null; chosenPrice: number | null }[] } }>(DRIFT_PROMPT_WATCHES_COLLECTION);
    await watches.updateMany({ "newModels.found.price": NEGATIVE }, { $pull: { "newModels.found": { price: NEGATIVE } } });
    await watches.updateMany(
      { "newModels.found.chosenPrice": NEGATIVE },
      { $set: { "newModels.found.$[row].chosenPrice": null } },
      { arrayFilters: [{ "row.chosenPrice": NEGATIVE }] },
    );

    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).updateMany(
      { $or: [{ "models.input1kTokens": NEGATIVE }, { "models.output1kTokens": NEGATIVE }] },
      { $unset: { "models.$[line].input1kTokens": "", "models.$[line].output1kTokens": "" } },
      { arrayFilters: [{ $or: [{ "line.input1kTokens": NEGATIVE }, { "line.output1kTokens": NEGATIVE }] }] },
    );
  },
};
