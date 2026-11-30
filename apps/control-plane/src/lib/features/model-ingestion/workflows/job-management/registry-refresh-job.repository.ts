import { type Db, ObjectId } from "mongodb";
import {
  REGISTRY_REFRESH_JOBS_COLLECTION,
  emptyRegistryRefreshStats,
  type RegistryRefreshJobDocument,
  type RegistryRefreshJobStatus,
  type RegistryRefreshSource,
  type RegistryRefreshStats,
  type RegistryRefreshTrigger,
} from "./registry-refresh.schema";

export interface LatestSourceRefreshJob {
  jobId: ObjectId;
  status: RegistryRefreshJobStatus;
  at: Date;
  sourceCount: number;
  failedProviderConnectionIds?: ObjectId[];
}

export class RegistryRefreshJobRepository {
  constructor(private db: Db) {}

  async insertQueued(input: {
    createdBy: ObjectId;
    sources: RegistryRefreshSource[];
    sourceNames?: string[];
    trigger: RegistryRefreshTrigger;
    providerConnectionId?: ObjectId;
    providerConnectionIds?: ObjectId[];
    platformJobId?: ObjectId;
  }): Promise<RegistryRefreshJobDocument> {
    const now = new Date();
    const doc: Omit<RegistryRefreshJobDocument, "_id"> = {
      status: "queued",
      trigger: input.trigger,
      ...(input.platformJobId ? { platformJobId: input.platformJobId } : {}),
      sources: input.sources,
      ...(input.sourceNames?.length ? { sourceNames: input.sourceNames } : {}),
      ...(input.providerConnectionId
        ? { providerConnectionId: input.providerConnectionId }
        : {}),
      ...(input.providerConnectionIds?.length
        ? { providerConnectionIds: input.providerConnectionIds }
        : {}),
      progress: 0,
      currentStep: "queued",
      stats: emptyRegistryRefreshStats(),
      createdBy: input.createdBy,
      createdAt: now,
    };

    const result = await this.db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .insertOne(doc as RegistryRefreshJobDocument);

    return { _id: result.insertedId, ...doc };
  }

  async findById(id: ObjectId): Promise<RegistryRefreshJobDocument | null> {
    return this.db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .findOne({ _id: id });
  }

  async findLatestByConnectionIds(connectionIds: ObjectId[]): Promise<Map<string, LatestSourceRefreshJob>> {
    if (connectionIds.length === 0) return new Map();
    const jobs = await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION)
      .aggregate<{ _id: ObjectId; latest: LatestSourceRefreshJob }>([
        { $match: { $or: [
          { providerConnectionId: { $in: connectionIds } },
          { providerConnectionIds: { $in: connectionIds } },
        ] } },
        {
          $project: {
            sourceIds: {
              $setDifference: [
                { $setUnion: [{ $ifNull: ["$providerConnectionIds", []] }, ["$providerConnectionId"]] },
                [null],
              ],
            },
            at: { $ifNull: ["$completedAt", "$startedAt", "$createdAt"] },
            createdAt: 1,
            status: 1,
            failedProviderConnectionIds: 1,
          },
        },
        {
          $set: {
            matchingIds: { $setIntersection: ["$sourceIds", connectionIds] },
            sourceCount: { $size: "$sourceIds" },
          },
        },
        { $unwind: "$matchingIds" },
        { $sort: { createdAt: -1, _id: -1 } },
        { $group: {
          _id: "$matchingIds",
          latest: { $first: {
            jobId: "$_id",
            status: "$status",
            at: "$at",
            sourceCount: "$sourceCount",
            failedProviderConnectionIds: "$failedProviderConnectionIds",
          } },
        } },
      ]).toArray();
    return new Map(jobs.map(({ _id, latest }) => [_id.toHexString(), latest]));
  }

  async findActiveJob(): Promise<RegistryRefreshJobDocument | null> {
    return this.db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .findOne({ status: { $in: ["queued", "running"] } });
  }

  async findActiveForPlatformJob(platformJobId: ObjectId): Promise<RegistryRefreshJobDocument | null> {
    return this.db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .findOne({ platformJobId, status: { $in: ["queued", "running"] } });
  }

  async findActivePlatformJobIds(platformJobIds: ObjectId[]): Promise<ObjectId[]> {
    if (platformJobIds.length === 0) return [];
    const docs = await this.db
      .collection<RegistryRefreshJobDocument>(REGISTRY_REFRESH_JOBS_COLLECTION)
      .find({
        platformJobId: { $in: platformJobIds },
        status: { $in: ["queued", "running"] },
      })
      .project<{ platformJobId: ObjectId }>({ platformJobId: 1 })
      .toArray();
    return docs.flatMap((doc) => (doc.platformJobId ? [doc.platformJobId] : []));
  }

  async list(options: {
    limit: number;
    offset: number;
    status?: RegistryRefreshJobStatus;
    platformJobId?: ObjectId;
  }): Promise<{ jobs: RegistryRefreshJobDocument[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (options.status) filter.status = options.status;
    if (options.platformJobId) filter.platformJobId = options.platformJobId;

    const col = this.db.collection<RegistryRefreshJobDocument>(
      REGISTRY_REFRESH_JOBS_COLLECTION,
    );

    const [jobs, total] = await Promise.all([
      col.find(filter).sort({ createdAt: -1 }).skip(options.offset).limit(options.limit).toArray(),
      col.countDocuments(filter),
    ]);

    return { jobs, total };
  }

  async markRunning(id: ObjectId, currentStep: string): Promise<void> {
    const now = new Date();
    await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: id },
      {
        $set: {
          status: "running",
          currentStep,
          startedAt: now,
          progress: 0.05,
        },
      },
    );
  }

  async updateProgress(
    id: ObjectId,
    progress: number,
    currentStep: string,
    stats: RegistryRefreshStats,
  ): Promise<void> {
    await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: id },
      { $set: { progress, currentStep, stats } },
    );
  }

  async markCompleted(
    id: ObjectId,
    stats: RegistryRefreshStats,
    failedProviderConnectionIds: ObjectId[],
  ): Promise<void> {
    await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: id },
      {
        $set: {
          status: "completed",
          progress: 1,
          currentStep: "completed",
          stats,
          failedProviderConnectionIds,
          completedAt: new Date(),
        },
        $unset: { errorMessage: "" },
      },
    );
  }

  async markFailed(id: ObjectId, errorMessage: string, stats: RegistryRefreshStats): Promise<void> {
    await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: id },
      {
        $set: {
          status: "failed",
          currentStep: "failed",
          errorMessage,
          stats,
          completedAt: new Date(),
        },
      },
    );
  }

  async markCancelled(id: ObjectId, stats: RegistryRefreshStats): Promise<void> {
    await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: id },
      {
        $set: {
          status: "cancelled",
          currentStep: "cancelled",
          stats,
          cancelledAt: new Date(),
          completedAt: new Date(),
        },
      },
    );
  }
}
