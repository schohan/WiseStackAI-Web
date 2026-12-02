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

  async findByTeam(teamId: ObjectId): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({
        organizationId: this.orgId,
        status: "active",
        $or: [
          { scope: "org" },
          { scope: "team", teamId },
        ],
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findOrgScoped(): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({ organizationId: this.orgId, scope: "org", status: "active" })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByBenchmark(benchmarkId: ObjectId): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({
        organizationId: this.orgId,
        scope: "benchmark",
        benchmarkId,
        status: "active",
      })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async findByPreset(presetId: ObjectId): Promise<GoldenDatasetDocument[]> {
    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .find({
        organizationId: this.orgId,
        presetId,
        status: "active",
      })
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

  async findByNameInScope(
    scope: "org" | "team" | "benchmark",
    name: string,
    scopeIds: {
      teamId?: ObjectId | null;
      benchmarkId?: ObjectId;
    },
  ): Promise<GoldenDatasetDocument | null> {
    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
      scope,
      name,
      status: "active",
    };
    if (scope === "org") {
      filter.teamId = null;
    } else if (scope === "team" && scopeIds.teamId) {
      filter.teamId = scopeIds.teamId;
    } else if (scope === "benchmark" && scopeIds.benchmarkId) {
      filter.benchmarkId = scopeIds.benchmarkId;
    }

    return this.db
      .collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION)
      .findOne(filter);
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
      input.scope === "org"
        ? null
        : input.teamId && input.teamId.trim() !== ""
          ? new ObjectId(input.teamId)
          : null;

    const doc: Omit<GoldenDatasetDocument, "_id"> = {
      organizationId: this.orgId,
      scope: input.scope,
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
    if (input.taskType) {
      doc.taskType = input.taskType;
    }
    if (input.fieldSchema?.length) {
      doc.fieldSchema = input.fieldSchema;
    }
    if (input.presetId) {
      doc.presetId = new ObjectId(input.presetId);
    }
    if (input.benchmarkId) {
      doc.benchmarkId = new ObjectId(input.benchmarkId);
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
  async replaceVersionSample(versionId: ObjectId, sample: GoldenDatasetSample): Promise<boolean> {
    const result = await this.db.collection<GoldenDatasetVersionDocument>(GOLDEN_DATASET_VERSIONS_COLLECTION).updateOne(
      { _id: versionId, organizationId: this.orgId, "samples.id": sample.id },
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
