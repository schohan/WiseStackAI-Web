import { type Db, ObjectId } from "mongodb";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  type GoldenDatasetDocument,
  type GoldenDatasetVersionDocument,
  type GoldenDatasetSample,
  type CreateDatasetInput,
  type UpdateDatasetInput,
  type DatasetVersionRef,
  type DatasetFormat,
} from "./golden-dataset.schema";

export class GoldenDatasetRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  // ── Dataset CRUD ────────────────────────────────────────────────────

  async findByTeam(teamId: ObjectId): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({ organizationId: this.orgId, teamId, status: "active" })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByProject(projectId: ObjectId): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({ organizationId: this.orgId, projectId, status: "active" })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findAll(): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({ organizationId: this.orgId, status: "active" })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByNameInTeam(
    teamId: ObjectId,
    name: string,
  ): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        teamId,
        name,
        status: "active",
      });
  }

  async findBySampleId(sampleId: string): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        sampleId,
        status: "active",
      });
  }

  async countSampleDatasets(): Promise<number> {
    return this.db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({
      organizationId: this.orgId,
      status: "active",
      isSample: true,
    });
  }

  async create(
    input: CreateDatasetInput,
    format: DatasetFormat,
    createdBy: ObjectId,
  ): Promise<GoldenDatasetDocument> {
    const now = new Date();

    const doc: Omit<GoldenDatasetDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: new ObjectId(input.teamId),
      name: input.name,
      currentVersion: 0,
      versions: [],
      format,
      status: "active",
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.projectId) {
      doc.projectId = new ObjectId(input.projectId);
    }
    if (input.description) {
      doc.description = input.description;
    }
    if (input.isSample === true) {
      doc.isSample = true;
    }
    if (input.sampleId) {
      doc.sampleId = input.sampleId;
    }

    const result = await this.db
      .collection(GOLDEN_DATASETS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as GoldenDatasetDocument;
  }

  async update(
    id: ObjectId,
    input: UpdateDatasetInput,
  ): Promise<GoldenDatasetDocument | null> {
    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    if (input.name !== undefined) {
      setFields.name = input.name;
    }
    if (input.description !== undefined) {
      setFields.description = input.description;
    }

    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOneAndUpdate(
        { _id: id, organizationId: this.orgId },
        { $set: setFields },
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(GOLDEN_DATASETS_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });

    return result.deletedCount === 1;
  }

  async countByOrg(): Promise<number> {
    return this.db
      .collection(GOLDEN_DATASETS_COLLECTION)
      .countDocuments({ organizationId: this.orgId, status: "active" });
  }

  async totalStorageMb(): Promise<number> {
    const pipeline = [
      { $match: { organizationId: this.orgId } },
      { $unwind: "$versions" },
      { $group: { _id: null, total: { $sum: "$versions.storageSizeMb" } } },
    ];
    const result = await this.db
      .collection(GOLDEN_DATASETS_COLLECTION)
      .aggregate<{ total: number }>(pipeline)
      .toArray();

    return result[0]?.total ?? 0;
  }

  async pushVersion(
    datasetId: ObjectId,
    versionRef: DatasetVersionRef,
  ): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOneAndUpdate(
        { _id: datasetId, organizationId: this.orgId },
        {
          $push: { versions: versionRef },
          $set: {
            currentVersion: versionRef.version,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
  }

  // ── Version document CRUD ───────────────────────────────────────────

  async createVersion(
    doc: Omit<GoldenDatasetVersionDocument, "_id">,
  ): Promise<GoldenDatasetVersionDocument> {
    const result = await this.db
      .collection(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .insertOne(doc);

    return {
      _id: result.insertedId,
      ...doc,
    } as GoldenDatasetVersionDocument;
  }

  async getVersion(
    versionId: ObjectId,
  ): Promise<GoldenDatasetVersionDocument | null> {
    return this.db
      .collection<GoldenDatasetVersionDocument>(
        GOLDEN_DATASET_VERSIONS_COLLECTION,
      )
      .findOne({ _id: versionId, organizationId: this.orgId });
  }

  async getVersionByNumber(
    datasetId: ObjectId,
    version: number,
  ): Promise<GoldenDatasetVersionDocument | null> {
    return this.db
      .collection<GoldenDatasetVersionDocument>(
        GOLDEN_DATASET_VERSIONS_COLLECTION,
      )
      .findOne({
        datasetId,
        organizationId: this.orgId,
        version,
      });
  }

  async getVersionSamples(
    versionId: ObjectId,
    skip: number,
    limit: number,
  ): Promise<{ samples: GoldenDatasetSample[]; total: number }> {
    const doc = await this.db
      .collection<GoldenDatasetVersionDocument>(
        GOLDEN_DATASET_VERSIONS_COLLECTION,
      )
      .findOne(
        { _id: versionId, organizationId: this.orgId },
        { projection: { "metadata.sampleCount": 1, samples: { $slice: [skip, limit] } } },
      );

    if (!doc) {
      return { samples: [], total: 0 };
    }

    return {
      samples: doc.samples,
      total: doc.metadata.sampleCount,
    };
  }

  async deleteVersionsByDataset(datasetId: ObjectId): Promise<number> {
    const result = await this.db
      .collection(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .deleteMany({ datasetId, organizationId: this.orgId });

    return result.deletedCount;
  }
}
