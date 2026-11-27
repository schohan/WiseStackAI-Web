import { type Db, ObjectId } from "mongodb";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";
import {
  EVALUATIONS_COLLECTION,
  EVALUATION_RESULTS_COLLECTION,
} from "../../../evaluations/workflows/runs/evaluation.schema";
import { STAGED_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/model-registry.schema";
import type { CreditUsageReason } from "../../../billing/workflows/accounts/billing.schema";
import {
  PROVIDER_COST_RECORDS_COLLECTION,
  type BillingRoute,
  type ProviderCostRecordDocument,
  type ProviderCostWrite,
} from "./provider-cost.schema";

const DAY_MS = 24 * 60 * 60 * 1000;

export class ProviderCostQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderCostQueryError";
  }
}

export interface ProviderCostQuery {
  from?: Date;
  to?: Date;
}

export interface ProviderCostOrgRow {
  organizationId: string;
  name: string;
  providerCostUsd: number;
  callCount: number;
}

export interface ProviderCostActivityRow {
  reason: string;
  providerCostUsd: number;
  callCount: number;
}

export interface ProviderCostProviderRow {
  billingProvider: string;
  providerCostUsd: number;
  callCount: number;
  organizations: ProviderCostOrgRow[];
  activities: ProviderCostActivityRow[];
}

export interface ProviderCostSummary {
  from: string;
  to: string;
  providers: ProviderCostProviderRow[];
}

interface GroupedCost {
  _id: { billingProvider: string; organizationId: ObjectId; reason: string };
  providerCostUsd: number;
  callCount: number;
}

export function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export async function recordProviderCosts(db: Db, writes: ProviderCostWrite[]): Promise<number> {
  const rows = writes.filter(
    (row) => row.sourceKey && Number.isFinite(row.providerCostUsd),
  );
  if (rows.length === 0) return 0;
  const now = new Date();
  const col = db.collection<ProviderCostRecordDocument>(PROVIDER_COST_RECORDS_COLLECTION);
  await col.bulkWrite(
    rows.map((row) => ({
      updateOne: {
        filter: { sourceKey: row.sourceKey },
        update: {
          $set: {
            organizationId: row.organizationId,
            ...(row.createdBy ? { createdBy: row.createdBy } : {}),
            activityId: row.activityId,
            reason: row.reason,
            billingProvider: row.billingProvider || "unknown",
            ...(row.connectionId ? { connectionId: row.connectionId } : {}),
            ...(row.modelId ? { modelId: row.modelId } : {}),
            displayName: row.displayName || "Model",
            providerCostUsd: row.providerCostUsd,
            ...(row.generationId ? { generationId: row.generationId } : {}),
            ...(row.servingProvider ? { servingProvider: row.servingProvider } : {}),
            createdAt: row.createdAt ?? now,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return rows.length;
}

export function evaluationCostSourceKey(
  evaluationId: string,
  modelId: string,
  sampleIndex: number,
  runIndex: number,
): string {
  return `evaluation:${evaluationId}:${modelId}:${sampleIndex}:${runIndex}`;
}

export function routeForProvider(
  routes: Array<BillingRoute & { providerId: string }> | undefined,
  providerId: string | undefined,
): BillingRoute {
  const match = routes?.find((route) => route.providerId === providerId);
  return {
    billingProvider: match?.billingProvider || "unknown",
    ...(match?.connectionId ? { connectionId: match.connectionId } : {}),
  };
}

export class ProviderCostService {
  constructor(private db: Db) {}

  async summarize(query: ProviderCostQuery = {}): Promise<ProviderCostSummary> {
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * DAY_MS);
    if (from > to) throw new ProviderCostQueryError("from must be before to");
    const grouped = await this.db
      .collection<ProviderCostRecordDocument>(PROVIDER_COST_RECORDS_COLLECTION)
      .aggregate<GroupedCost>([
        { $match: { createdAt: { $gte: from, $lte: to } } },
        {
          $group: {
            _id: {
              billingProvider: "$billingProvider",
              organizationId: "$organizationId",
              reason: "$reason",
            },
            providerCostUsd: { $sum: "$providerCostUsd" },
            callCount: { $sum: 1 },
          },
        },
      ])
      .toArray();

    const orgIds = [
      ...new Set(
        grouped
          .map((row) => row._id.organizationId)
          .filter((id) => id instanceof ObjectId)
          .map((id) => id.toString()),
      ),
    ].map((id) => new ObjectId(id));
    const orgs = orgIds.length
      ? await this.db
          .collection(ORGANIZATIONS_COLLECTION)
          .find({ _id: { $in: orgIds } }, { projection: { name: 1 } })
          .toArray()
      : [];
    const names = new Map(orgs.map((org) => [org._id.toString(), String(org.name ?? "")]));

    const providers = new Map<string, ProviderCostProviderRow>();
    for (const row of grouped) {
      const billingProvider = row._id.billingProvider || "unknown";
      const provider = providers.get(billingProvider) ?? {
        billingProvider,
        providerCostUsd: 0,
        callCount: 0,
        organizations: [],
        activities: [],
      };
      const cost = roundUsd(row.providerCostUsd);
      provider.providerCostUsd = roundUsd(provider.providerCostUsd + cost);
      provider.callCount += row.callCount;
      const orgId = row._id.organizationId?.toString() ?? "";
      const org = provider.organizations.find((item) => item.organizationId === orgId);
      if (org) {
        org.providerCostUsd = roundUsd(org.providerCostUsd + cost);
        org.callCount += row.callCount;
      } else {
        provider.organizations.push({
          organizationId: orgId,
          name: names.get(orgId) || "Organization",
          providerCostUsd: cost,
          callCount: row.callCount,
        });
      }
      const activity = provider.activities.find((item) => item.reason === row._id.reason);
      if (activity) {
        activity.providerCostUsd = roundUsd(activity.providerCostUsd + cost);
        activity.callCount += row.callCount;
      } else {
        provider.activities.push({
          reason: row._id.reason,
          providerCostUsd: cost,
          callCount: row.callCount,
        });
      }
      providers.set(billingProvider, provider);
    }

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      providers: [...providers.values()]
        .map((provider) => ({
          ...provider,
          organizations: provider.organizations.sort((a, b) => b.providerCostUsd - a.providerCostUsd),
          activities: provider.activities.sort((a, b) => b.providerCostUsd - a.providerCostUsd),
        }))
        .sort((a, b) => b.providerCostUsd - a.providerCostUsd),
    };
  }
}

export function parseProviderCostQuery(url: URL): ProviderCostQuery {
  const query: ProviderCostQuery = {};
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from) query.from = parseDateParam(from, "from");
  if (to) query.to = parseDateParam(to, "to");
  return query;
}

function parseDateParam(value: string, bound: "from" | "to"): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(bound === "to" ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ProviderCostQueryError(`Invalid ${bound} date`);
  }
  return date;
}

interface StoredEvaluationResult {
  evaluationId: ObjectId;
  organizationId: ObjectId;
  modelId: ObjectId;
  sampleIndex: number;
  runIndex: number;
  metadata?: {
    providerCostUsd?: number;
    generationId?: string;
    servedModel?: string;
    provider?: string;
  };
  createdAt?: Date;
}

interface StoredEvaluation {
  _id: ObjectId;
  createdBy?: ObjectId;
  billingRoutes?: Array<BillingRoute & { providerId: string }>;
  modelIds?: ObjectId[];
  modelSnapshots?: Array<{ modelId: string; displayName: string | null }>;
}

/**
 * One-shot copy of evaluation result dollars into providerCostRecords.
 * Matcher and prompt history did not keep provider dollars.
 */
export async function backfillProviderCosts(db: Db): Promise<{ upserted: number }> {
  const results = db.collection<StoredEvaluationResult>(EVALUATION_RESULTS_COLLECTION);
  const evaluations = db.collection<StoredEvaluation>(EVALUATIONS_COLLECTION);
  let upserted = 0;
  const cursor = results.find({ "metadata.providerCostUsd": { $type: "number" } });
  const batch: ProviderCostWrite[] = [];
  const evalCache = new Map<string, StoredEvaluation | null>();
  const modelProviders = new Map<string, string | undefined>();

  const flush = async () => {
    if (batch.length === 0) return;
    upserted += await recordProviderCosts(db, batch.splice(0, batch.length));
  };

  for await (const row of cursor) {
    if (!Number.isFinite(row.metadata?.providerCostUsd)) continue;
    const evalId = row.evaluationId.toString();
    let evaluation = evalCache.get(evalId);
    if (evaluation === undefined) {
      evaluation = await evaluations.findOne(
        { _id: row.evaluationId },
        { projection: { createdBy: 1, billingRoutes: 1, modelSnapshots: 1 } },
      );
      evalCache.set(evalId, evaluation);
    }
    const modelKey = row.modelId.toString();
    let providerId = modelProviders.get(modelKey);
    if (providerId === undefined && !modelProviders.has(modelKey)) {
      const model = await db.collection<{ providerId?: ObjectId }>(STAGED_MODELS_COLLECTION).findOne(
        { _id: row.modelId },
        { projection: { providerId: 1 } },
      );
      providerId = model?.providerId?.toString();
      modelProviders.set(modelKey, providerId);
    }
    const route = routeForProvider(evaluation?.billingRoutes, providerId);
    batch.push({
      sourceKey: evaluationCostSourceKey(
        evalId,
        row.modelId.toString(),
        row.sampleIndex,
        row.runIndex,
      ),
      organizationId: row.organizationId,
      ...(evaluation?.createdBy ? { createdBy: evaluation.createdBy } : {}),
      activityId: evalId,
      reason: "evaluation_run" satisfies CreditUsageReason,
      billingProvider: route.billingProvider,
      ...(route.connectionId ? { connectionId: route.connectionId } : {}),
      modelId: row.modelId.toString(),
      displayName:
        evaluation?.modelSnapshots?.find((snapshot) => snapshot.modelId === modelKey)?.displayName ||
        row.metadata?.servedModel ||
        row.modelId.toString(),
      providerCostUsd: row.metadata!.providerCostUsd!,
      ...(row.metadata?.generationId ? { generationId: row.metadata.generationId } : {}),
      ...(row.metadata?.provider ? { servingProvider: row.metadata.provider } : {}),
      ...(row.createdAt ? { createdAt: row.createdAt } : {}),
    });
    if (batch.length >= 200) await flush();
  }
  await flush();
  return { upserted };
}
