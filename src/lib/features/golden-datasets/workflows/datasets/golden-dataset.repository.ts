import { type Db, ObjectId } from "mongodb";
import type { DatasetPiiScan } from "./pii-scan";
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
  EXAMPLE_SLICE_SAMPLE_IDS,
} from "./golden-dataset.schema";

export class GoldenDatasetRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  // ── Dataset CRUD ────────────────────────────────────────────────────

  async findByProject(projectId: ObjectId): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({
        organizationId: this.orgId,
        projectId,
        status: "active",
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findById(id: ObjectId): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByNameInProject(projectId: ObjectId, name: string): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne({ organizationId: this.orgId, projectId, name, status: "active" });
  }

  /** Versions whose current cases include a row saved from this Quick Compare. Newest first. */
  async findVersionsByQuickCompare(quickCompareId: string): Promise<GoldenDatasetVersionDocument[]> {
    return this.db
      .collection<GoldenDatasetVersionDocument>(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .find({
        organizationId: this.orgId,
        "samples.metadata.quickCompareId": quickCompareId,
      })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();
  }

  async findBySampleId(projectId: ObjectId, sampleId: string): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        projectId,
        sampleId,
        status: "active",
      });
  }

  async countSampleDatasets(): Promise<number> {
    return this.db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({
      organizationId: this.orgId,
      status: "active",
      isSample: true,
      sampleId: { $nin: [...EXAMPLE_SLICE_SAMPLE_IDS] },
    });
  }

  async countExampleSlices(): Promise<number> {
    return this.db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({
      organizationId: this.orgId,
      status: "active",
      sampleId: { $in: [...EXAMPLE_SLICE_SAMPLE_IDS] },
    });
  }

  async create(
    input: CreateDatasetInput,
    format: DatasetFormat,
    createdBy: ObjectId,
  ): Promise<GoldenDatasetDocument> {
    const now = new Date();

    const teamId =
      input.teamId && input.teamId.trim() !== "" ? new ObjectId(input.teamId) : null;

    const doc: Omit<GoldenDatasetDocument, "_id"> = {
      organizationId: this.orgId,
      projectId: new ObjectId(input.projectId),
      teamId,
      name: input.name,
      currentVersion: 0,
      versions: [],
      format,
      status: "active",
      createdBy,
      createdAt: now,
      updatedAt: now,
    };

    if (input.description) {
      doc.description = input.description;
    }
    if (input.isSample === true) {
      doc.isSample = true;
    }
    if (input.sampleId) {
      doc.sampleId = input.sampleId;
    }
    if (input.taskType) {
      doc.taskType = input.taskType;
    }
    if (input.fieldSchema?.length) {
      doc.fieldSchema = input.fieldSchema;
    }
    if (input.criteria?.length) {
      doc.criteria = input.criteria;
    }
    if (input.hasImages) {
      doc.hasImages = true;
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
    if (input.reviewStatus !== undefined) {
      setFields.reviewStatus = input.reviewStatus;
    }
    if (input.taskType !== undefined) {
      setFields.taskType = input.taskType;
    }
    if (input.fieldSchema !== undefined) {
      setFields.fieldSchema = input.fieldSchema;
    }
    if (input.criteria !== undefined) {
      setFields.criteria = input.criteria;
    }
    if (input.hasImages !== undefined) {
      setFields.hasImages = input.hasImages;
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

  /** Makes `versionRef` the current version, unless another one was added since `baseVersion` was read (null). */
  async pushVersion(
    datasetId: ObjectId,
    versionRef: DatasetVersionRef,
    baseVersion: number,
  ): Promise<GoldenDatasetDocument | null> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOneAndUpdate(
        { _id: datasetId, organizationId: this.orgId, currentVersion: baseVersion },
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

  async deleteVersion(versionId: ObjectId): Promise<void> {
    await this.db
      .collection(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .deleteOne({ _id: versionId, organizationId: this.orgId });
  }

  /** A version stored before `before` that its dataset never listed: a save that stopped half way. */
  async deleteUnlistedVersion(datasetId: ObjectId, version: number, before: Date): Promise<boolean> {
    const result = await this.db
      .collection(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .deleteOne({ datasetId, organizationId: this.orgId, version, createdAt: { $lt: before } });
    return result.deletedCount === 1;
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

  /** Stores a version's PII scan and mirrors its status onto the dataset's version list. */
  async setVersionPiiScan(datasetId: ObjectId, versionId: ObjectId, scan: DatasetPiiScan): Promise<void> {
    await this.db
      .collection(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .updateOne({ _id: versionId, organizationId: this.orgId }, { $set: { "metadata.piiScan": scan } });
    await this.db
      .collection(GOLDEN_DATASETS_COLLECTION)
      .updateOne(
        { _id: datasetId, organizationId: this.orgId },
        { $set: { "versions.$[v].piiStatus": scan.status } },
        { arrayFilters: [{ "v.versionId": versionId }] },
      );
  }

  async markCurrentVersionReviewed(dataset: GoldenDatasetDocument): Promise<void> {
    const current = dataset.versions.find((version) => version.version === dataset.currentVersion);
    if (!current) return;
    await this.db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).updateOne(
      { _id: current.versionId, organizationId: this.orgId },
      { $set: { "metadata.reviewStatus": "reviewed" } },
    );
  }

  /** Replaces one case in a stored version, matched by its id. */
  /** Replaces one case, only while its expected value is still `expected`. False when it isn't. */
  async replaceVersionSample(
    versionId: ObjectId,
    sample: GoldenDatasetSample,
    expected: GoldenDatasetSample["expected"],
  ): Promise<boolean> {
    const result = await this.db.collection<GoldenDatasetVersionDocument>(GOLDEN_DATASET_VERSIONS_COLLECTION).updateOne(
      { _id: versionId, organizationId: this.orgId, samples: { $elemMatch: { id: sample.id, expected } } },
      { $set: { "samples.$": sample } },
    );
    return result.matchedCount === 1;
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

  async deleteVersionsByDataset(datasetId: ObjectId): Promise<number> {
    const result = await this.db
      .collection(GOLDEN_DATASET_VERSIONS_COLLECTION)
      .deleteMany({ datasetId, organizationId: this.orgId });

    return result.deletedCount;
  }
}
