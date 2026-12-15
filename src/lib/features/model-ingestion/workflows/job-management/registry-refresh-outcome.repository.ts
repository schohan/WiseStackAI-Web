import { type Db, ObjectId } from "mongodb";
import { STAGED_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/model-registry.schema";
import {
  REFRESH_HISTORY_LIMIT,
  REGISTRY_REFRESH_OUTCOMES_COLLECTION,
  summarizeRefreshRuns,
  worseRefreshOutcome,
  type RefreshRunSummary,
  type RegistryRefreshOutcomeDocument,
  type RegistryRefreshOutcomeKind,
  type RegistryRefreshPhase,
} from "./registry-refresh-outcome.schema";

export interface RecordRegistryRefreshOutcomeInput {
  jobId: ObjectId;
  openRouterId: string;
  stagedModelId?: ObjectId;
  providerSlug?: string;
  outcome: RegistryRefreshOutcomeKind;
  phase: RegistryRefreshPhase;
  message?: string;
  at?: Date;
}

export interface RegistryRefreshOutcomeRow {
  openRouterId: string;
  stagedModelId: string | null;
  providerSlug: string | null;
  outcome: RegistryRefreshOutcomeKind;
  phase: RegistryRefreshPhase;
  message: string | null;
  at: string;
}

export async function recordRegistryRefreshOutcome(
  db: Db,
  input: RecordRegistryRefreshOutcomeInput,
): Promise<void> {
  const at = input.at ?? new Date();
  const doc: Omit<RegistryRefreshOutcomeDocument, "_id"> = {
    jobId: input.jobId,
    openRouterId: input.openRouterId,
    outcome: input.outcome,
    phase: input.phase,
    at,
  };
  if (input.stagedModelId) doc.stagedModelId = input.stagedModelId;
  if (input.providerSlug) doc.providerSlug = input.providerSlug;
  if (input.message) doc.message = input.message;

  await db.collection<RegistryRefreshOutcomeDocument>(REGISTRY_REFRESH_OUTCOMES_COLLECTION).insertOne(
    doc as RegistryRefreshOutcomeDocument,
  );

  if (!input.stagedModelId) return;

  const staged = db.collection(STAGED_MODELS_COLLECTION);
  const existing = await staged.findOne(
    { _id: input.stagedModelId },
    { projection: { lastRefresh: 1 } },
  );
  const previous = existing?.lastRefresh as
    | { jobId?: ObjectId; outcome?: RegistryRefreshOutcomeKind }
    | undefined;
  const sameJob =
    previous?.jobId instanceof ObjectId && previous.jobId.equals(input.jobId);
  const outcome =
    sameJob && previous?.outcome
      ? worseRefreshOutcome(previous.outcome, input.outcome)
      : input.outcome;

  await staged.updateOne(
    { _id: input.stagedModelId },
    { $set: { lastRefresh: { jobId: input.jobId, at, outcome } } },
  );
}

export class RegistryRefreshOutcomeRepository {
  constructor(private db: Db) {}

  async listForJob(
    jobId: ObjectId,
    options: { outcome?: RegistryRefreshOutcomeKind; limit: number; offset: number },
  ): Promise<{
    outcomes: RegistryRefreshOutcomeRow[];
    total: number;
    counts: Record<RegistryRefreshOutcomeKind, number>;
  }> {
    const col = this.db.collection<RegistryRefreshOutcomeDocument>(
      REGISTRY_REFRESH_OUTCOMES_COLLECTION,
    );
    const base = { jobId };
    const filter = options.outcome ? { ...base, outcome: options.outcome } : base;

    const [docs, total, grouped] = await Promise.all([
      col
        .find(filter)
        .sort({ at: 1, openRouterId: 1 })
        .skip(options.offset)
        .limit(options.limit)
        .toArray(),
      col.countDocuments(filter),
      col
        .aggregate<{ _id: RegistryRefreshOutcomeKind; n: number }>([
          { $match: base },
          { $group: { _id: "$outcome", n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    const counts: Record<RegistryRefreshOutcomeKind, number> = {
      created: 0,
      updated: 0,
      skipped: 0,
      error: 0,
    };
    for (const row of grouped) {
      if (row._id in counts) counts[row._id] = row.n;
    }

    return {
      outcomes: docs.map((doc) => ({
        openRouterId: doc.openRouterId,
        stagedModelId: doc.stagedModelId?.toString() ?? null,
        providerSlug: doc.providerSlug ?? null,
        outcome: doc.outcome,
        phase: doc.phase,
        message: doc.message ?? null,
        at: doc.at.toISOString(),
      })),
      total,
      counts,
    };
  }

  async listRecentRuns(
    openRouterId: string,
    limit = REFRESH_HISTORY_LIMIT,
  ): Promise<RefreshRunSummary[]> {
    const docs = await this.db
      .collection<RegistryRefreshOutcomeDocument>(REGISTRY_REFRESH_OUTCOMES_COLLECTION)
      .find({ openRouterId })
      .sort({ at: -1 })
      .limit(limit * 6)
      .toArray();

    return summarizeRefreshRuns(
      docs.map((doc) => ({
        jobId: doc.jobId.toString(),
        at: doc.at.toISOString(),
        outcome: doc.outcome,
        phase: doc.phase,
        message: doc.message,
      })),
      limit,
    );
  }
}
