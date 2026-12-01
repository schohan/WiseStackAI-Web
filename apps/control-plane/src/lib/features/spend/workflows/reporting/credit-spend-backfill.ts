import { type Collection, type Db, ObjectId } from "mongodb";
import { BENCHMARKS_COLLECTION } from "../../../benchmarks/workflows/runs/benchmark.schema";
import { QUICK_COMPARES_COLLECTION } from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { resolveModelPricing } from "../../../model-registry/workflows/catalog/model-pricing";
import {
  CREDIT_USAGE_RECORDS_COLLECTION,
  type CreditSpendAttribution,
  type CreditSpendModelLine,
  type CreditUsageReason,
  type CreditUsageRecordDocument,
} from "../../../billing/workflows/accounts/billing.schema";
import { buildEqualModelLines, refundLedgerOptions } from "./credit-spend-lines";
import { loadInferenceRateSnapshots } from "./credit-spend-rates";

const SPEND_REASONS: CreditUsageReason[] = ["benchmark_run", "quick_compare"];

export interface CreditSpendBackfillResult {
  chargesUpdated: number;
  refundsUpdated: number;
  skipped: number;
}

export async function backfillCreditSpend(db: Db): Promise<CreditSpendBackfillResult> {
  const col = db.collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION);
  const charges = await col
    .find({
      reason: { $in: SPEND_REASONS },
      activityId: { $exists: false },
    })
    .toArray();

  let chargesUpdated = 0;
  let skipped = 0;
  for (const charge of charges) {
    const attribution = await attributionForCharge(db, charge);
    if (!attribution?.activityId) {
      skipped += 1;
      continue;
    }
    await col.updateOne({ _id: charge._id }, { $set: attributionSet(attribution) });
    chargesUpdated += 1;
  }

  const refunds = await col
    .find({
      reason: "refund",
      activityId: { $exists: false },
      $or: [{ benchmarkId: { $exists: true } }, { referenceId: { $type: "string" } }],
    })
    .toArray();

  let refundsUpdated = 0;
  for (const refund of refunds) {
    const charge = await findCharge(col, refund);
    if (!charge?.activityId) {
      skipped += 1;
      continue;
    }
    const options = refundLedgerOptions(charge, refund.amount, {
      benchmarkId: refund.benchmarkId ?? charge.benchmarkId,
      referenceId: refund.referenceId ?? charge.referenceId,
    });
    if (!options.attribution) {
      skipped += 1;
      continue;
    }
    await col.updateOne(
      { _id: refund._id },
      { $set: attributionSet(options.attribution) },
    );
    refundsUpdated += 1;
  }

  return { chargesUpdated, refundsUpdated, skipped };
}

async function attributionForCharge(
  db: Db,
  charge: CreditUsageRecordDocument,
): Promise<CreditSpendAttribution | null> {
  if (charge.reason === "benchmark_run" && charge.benchmarkId) {
    return benchmarkAttribution(db, charge);
  }
  if (charge.reason === "quick_compare" && charge.referenceId && ObjectId.isValid(charge.referenceId)) {
    return quickCompareAttribution(db, charge);
  }
  return null;
}

async function benchmarkAttribution(
  db: Db,
  charge: CreditUsageRecordDocument,
): Promise<CreditSpendAttribution | null> {
  const benchmark = await db.collection(BENCHMARKS_COLLECTION).findOne({
    _id: charge.benchmarkId,
    organizationId: charge.organizationId,
  });
  if (!benchmark) {
    return { activityId: charge.benchmarkId?.toString() };
  }
  const modelIds = Array.isArray(benchmark.modelIds)
    ? benchmark.modelIds.filter((id): id is ObjectId => id instanceof ObjectId)
    : [];
  const models = modelIds.length
    ? await db
        .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
        .find({ _id: { $in: modelIds } })
        .toArray()
    : [];
  const providerIds = [...new Set(models.map((model) => model.providerId.toString()))].map(
    (id) => new ObjectId(id),
  );
  const providers = providerIds.length
    ? await db
        .collection<ProviderDocument>(PROVIDERS_COLLECTION)
        .find({ _id: { $in: providerIds } })
        .toArray()
    : [];
  const providerById = new Map(providers.map((provider) => [provider._id.toString(), provider]));
  const lines = buildEqualModelLines(
    charge.amount,
    models.map((model) => {
      const pricing = resolveModelPricing(model.pricing);
      const provider = providerById.get(model.providerId.toString());
      return {
        modelId: model._id.toString(),
        displayName: model.displayName,
        ...(provider ? { providerSlug: provider.slug } : {}),
        sampleCount: 1,
        unitCredits: 0,
        input1kTokens: pricing.input1kTokens,
        output1kTokens: pricing.output1kTokens,
        currency: pricing.currency,
        rateSource: "backfill" as const,
      };
    }),
  );
  return scopeFromRun(benchmark, charge.benchmarkId!.toString(), lines);
}

async function quickCompareAttribution(
  db: Db,
  charge: CreditUsageRecordDocument,
): Promise<CreditSpendAttribution | null> {
  const matcher = await db.collection(QUICK_COMPARES_COLLECTION).findOne({
    _id: new ObjectId(charge.referenceId),
    organizationId: charge.organizationId,
  });
  if (!matcher) return { activityId: charge.referenceId };
  const snapshots = Array.isArray(matcher.models) ? matcher.models : [];
  const rates = await loadInferenceRateSnapshots(
    db,
    snapshots
      .map((model) => (typeof model?.inferenceId === "string" ? model.inferenceId : ""))
      .filter(Boolean),
  );
  const lines = buildEqualModelLines(
    charge.amount,
    snapshots
      .filter((model) => typeof model?.inferenceId === "string")
      .map((model) => {
        const pricing = rates.get(model.inferenceId as string);
        return {
          inferenceId: model.inferenceId as string,
          displayName: String(model.displayName ?? model.inferenceId),
          ...(typeof model.providerSlug === "string" ? { providerSlug: model.providerSlug } : {}),
          sampleCount: 1,
          unitCredits: 0,
          rateSource: "backfill" as const,
          ...(pricing
            ? {
                input1kTokens: pricing.input1kTokens,
                output1kTokens: pricing.output1kTokens,
                currency: pricing.currency,
              }
            : {}),
        };
      }),
  );
  return scopeFromRun(matcher, charge.referenceId!, lines);
}

function scopeFromRun(
  run: Record<string, unknown>,
  activityId: string,
  models: CreditSpendModelLine[],
): CreditSpendAttribution {
  const teamId = run.teamId instanceof ObjectId ? run.teamId : null;
  const projectId = run.projectId instanceof ObjectId ? run.projectId : null;
  const workspaceId = run.presetId instanceof ObjectId ? run.presetId : null;
  const createdBy = run.createdBy instanceof ObjectId ? run.createdBy : undefined;
  return {
    activityId,
    teamId,
    projectId,
    workspaceId,
    ...(createdBy ? { createdBy } : {}),
    ...(models.length > 0 ? { models } : {}),
  };
}

function attributionSet(attribution: CreditSpendAttribution): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  if (attribution.activityId) set.activityId = attribution.activityId;
  if (attribution.teamId !== undefined) set.teamId = attribution.teamId;
  if (attribution.projectId !== undefined) set.projectId = attribution.projectId;
  if (attribution.workspaceId !== undefined) set.workspaceId = attribution.workspaceId;
  if (attribution.createdBy) set.createdBy = attribution.createdBy;
  if (attribution.models && attribution.models.length > 0) set.models = attribution.models;
  if (attribution.reversesUsageId) set.reversesUsageId = attribution.reversesUsageId;
  if (attribution.spendReason) set.spendReason = attribution.spendReason;
  return set;
}

async function findCharge(
  col: Collection<CreditUsageRecordDocument>,
  refund: CreditUsageRecordDocument,
): Promise<CreditUsageRecordDocument | null> {
  const ors: Record<string, unknown>[] = [];
  if (refund.benchmarkId) ors.push({ benchmarkId: refund.benchmarkId, reason: "benchmark_run" });
  if (refund.referenceId) {
    ors.push({ referenceId: refund.referenceId, reason: { $in: SPEND_REASONS } });
  }
  if (ors.length === 0) return null;
  return col.findOne({
    organizationId: refund.organizationId,
    activityId: { $exists: true },
    $or: ors,
  }) as Promise<CreditUsageRecordDocument | null>;
}
