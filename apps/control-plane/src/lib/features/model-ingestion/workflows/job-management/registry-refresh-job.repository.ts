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

  async markCompleted(id: ObjectId, stats: RegistryRefreshStats): Promise<void> {
    await this.db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: id },
      {
        $set: {
          status: "completed",
          progress: 1,
          currentStep: "completed",
          stats,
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
