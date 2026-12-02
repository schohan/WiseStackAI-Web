import { type Db, ObjectId } from "mongodb";
import { taskTypeForFamily } from "../../../../dataset-task-types";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import { tryChargeStorageOverage } from "../../../billing/workflows/accounts/storage-overage";
import { GoldenDatasetRepository } from "./golden-dataset.repository";
import { PresetRepository } from "../../../../modules/presets/preset.repository";
import { BenchmarkRepository } from "../../../benchmarks/workflows/runs/benchmark.repository";
import {
  TIER_DATASET_LIMITS,
  TIER_DATASET_STORAGE_LIMITS,
  TIER_SAMPLE_DATASET_CARVEOUT,
  EXAMPLE_SLICE_SAMPLE_IDS,
  isExampleSliceSampleId,
  type GoldenDatasetDocument,
  type GoldenDatasetVersionDocument,
  type GoldenDatasetSample,
  type CreateDatasetInput,
  type UpdateDatasetInput,
  type DatasetFormat,
  type DatasetVersionRef,
  type ExpectedAssertion,
  type GoldenDatasetCaseKind,
  type JsonObject,
  type JsonValue,
  GOLDEN_DATASET_CASE_KINDS,
  DatasetNotFoundError,
  DatasetNameConflictError,
  DatasetLimitError,
  DatasetStorageLimitError,
  DatasetInUseError,
  DatasetFormatError,
  type DatasetImportSource,
  SampleAlreadyImportedError,
  DATASET_QUESTION_TYPES,
  type DatasetQuestionType,
  type DatasetToolRef,
  type DatasetTurn,
  type FrozenObservation,
} from "./golden-dataset.schema";
import { detectDialect, dialectCell, importDialectRows } from "./dialect-import";
import { CaseFileService, parseCaseFiles } from "../case-files/case-files";
import {
  datasetQualityWarnings,
  unreviewedCaseCount,
  DatasetProfileError,
  presentSample,
  profileSamples,
  type DatasetProfile,
} from "./dataset-profile";
import { maskSample, scanSamples, type DatasetPiiScan, type PiiType } from "./pii-scan";
import {
  getCatalogEntry,
  materializeBundledFiles,
  loadSampleRows,
} from "./sample-catalog";

// ── Types ────────────────────────────────────────────────────────────

interface DatasetContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Service ──────────────────────────────────────────────────────────

export class GoldenDatasetService {
  private repo: GoldenDatasetRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new GoldenDatasetRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createDataset(
    input: CreateDatasetInput,
    samples: GoldenDatasetSample[],
    ctx: DatasetContext,
  ): Promise<GoldenDatasetDocument> {
    if (input.scope === "benchmark" && !input.benchmarkId) {
      throw new DatasetFormatError("benchmarkId is required for benchmark-scoped datasets");
    }
    if (input.scope === "team" && (!input.teamId || input.teamId.trim() === "")) {
      throw new DatasetFormatError("teamId is required for team-scoped datasets");
    }

    const existing = await this.repo.findByNameInScope(
      input.scope,
      input.name,
      {
        teamId:
          input.teamId && input.teamId.trim() !== ""
            ? new ObjectId(input.teamId)
            : null,
        benchmarkId: input.benchmarkId
          ? new ObjectId(input.benchmarkId)
          : undefined,
      },
    );
    if (existing) {
      throw new DatasetNameConflictError(input.name);
    }

    await this.checkDatasetLimitForCreate(Boolean(input.isSample), input.sampleId);

    const storageSizeMb = this.estimateStorageMb(samples);
    await this.checkStorageLimit(storageSizeMb, {
      isSampleDataset: Boolean(input.isSample),
    });

    const dataset = await this.repo.create(input, input.format, ctx.actorId);

    const prepared = GoldenDatasetService.prepareStoredSamples(samples);
    const metadata = this.computeMetadata(prepared.samples, prepared.profile);
    const versionDoc = await this.repo.createVersion({
      datasetId: dataset._id,
      organizationId: this.orgId,
      version: 1,
      samples: prepared.samples,
      metadata,
      storageSizeMb,
      status: "ready",
      createdBy: ctx.actorId,
      createdAt: new Date(),
    });

    const versionRef: DatasetVersionRef = {
      version: 1,
      versionId: versionDoc._id,
      sampleCount: metadata.sampleCount,
      storageSizeMb,
      status: "ready",
      ...(metadata.piiScan ? { piiStatus: metadata.piiScan.status } : {}),
      createdBy: ctx.actorId,
      createdAt: versionDoc.createdAt,
    };

    const updated = await this.repo.pushVersion(dataset._id, versionRef);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: input.isSample ? "dataset.create.from_sample" : "dataset.create",
        resourceType: "dataset",
        resourceId: dataset._id,
        after: {
          ...(updated as unknown as Record<string, unknown>),
          ...(input.sampleId ? { sampleId: input.sampleId } : {}),
        },
        headers: ctx.headers,
      }),
    );

    return updated ?? dataset;
  }

  async importSample(
    input: { sampleId: string; teamId: string; projectId?: string },
    ctx: DatasetContext,
  ): Promise<GoldenDatasetDocument> {
    const existing = await this.repo.findBySampleId(input.sampleId);
    if (existing) {
      throw new SampleAlreadyImportedError(input.sampleId);
    }

    const entry = getCatalogEntry(input.sampleId);
    if (!entry) {
      throw new DatasetFormatError(`Unknown sample id: ${input.sampleId}`);
    }

    const rows = await loadSampleRows(input.sampleId);
    // Document samples carry bundled images; store them for this organisation first.
    const teamId = ObjectId.isValid(input.teamId) ? new ObjectId(input.teamId) : null;
    const files = new CaseFileService(this.db, this.orgId);
    const samples = entry.hasFiles
      ? await materializeBundledFiles(rows, (name, data) => files.upload({ teamId, fileName: name, data }, ctx))
      : rows;
    const parsed = GoldenDatasetService.parseSamples(samples, "json");

    const createInput: CreateDatasetInput = {
      scope: "team",
      teamId: input.teamId,
      projectId: input.projectId,
      name: entry.title,
      description: entry.description,
      format: "json",
      isSample: true,
      sampleId: input.sampleId,
      taskType: entry.taskType ?? taskTypeForFamily(parsed.length > 0 ? profileSamples(parsed).family : undefined),
      ...(entry.fieldSchema ? { fieldSchema: entry.fieldSchema } : {}),
    };

    return this.createDataset(createInput, parsed, ctx);
  }

  /** Three-row copy of a sample dataset used by example benchmarks. Idempotent per sample id. */
  async ensureExampleSlice(
    input: {
      sampleId: string;
      teamId: string;
      name: string;
      description: string;
      rows: GoldenDatasetSample[];
    },
    ctx: DatasetContext,
  ): Promise<GoldenDatasetDocument> {
    if (!isExampleSliceSampleId(input.sampleId)) {
      throw new DatasetFormatError(`Not an example dataset id: ${input.sampleId}`);
    }
    const existing = await this.repo.findBySampleId(input.sampleId);
    if (existing) return existing;
    if (input.rows.length === 0) {
      throw new DatasetFormatError(`Example ${input.sampleId} has no rows`);
    }
    return this.createDataset(
      {
        scope: "team",
        teamId: input.teamId,
        name: input.name,
        description: input.description,
        format: "json",
        isSample: true,
        sampleId: input.sampleId,
      },
      input.rows,
      ctx,
    );
  }

  async getDataset(
    datasetId: ObjectId,
  ): Promise<GoldenDatasetDocument | null> {
    return this.repo.findById(datasetId);
  }

  async findActiveByName(
    scope: "org" | "team" | "benchmark",
    name: string,
    teamId: ObjectId | null,
  ): Promise<GoldenDatasetDocument | null> {
    return this.repo.findByNameInScope(scope, name, { teamId });
  }

  /** The active dataset whose current version holds a case saved from this Quick Compare. */
  async findDatasetForQuickCompare(quickCompareId: string): Promise<GoldenDatasetDocument | null> {
    const versions = await this.repo.findVersionsByQuickCompare(quickCompareId);
    for (const version of versions) {
      const dataset = await this.repo.findById(version.datasetId);
      if (!dataset || dataset.status !== "active") continue;
      if (dataset.currentVersion !== version.version) continue;
      return dataset;
    }
    return null;
  }

  async listDatasets(
    teamId?: ObjectId,
    projectId?: ObjectId,
    presetId?: ObjectId,
    benchmarkId?: ObjectId,
  ): Promise<GoldenDatasetDocument[]> {
    if (benchmarkId) {
      const evalScoped = await this.repo.findByBenchmark(benchmarkId);
      const team = teamId ? await this.repo.findByTeam(teamId) : [];
      const org = await this.repo.findOrgScoped();
      const byId = new Map<string, GoldenDatasetDocument>();
      for (const d of [...evalScoped, ...team, ...org]) {
        byId.set(d._id.toString(), d);
      }
      // A copied draft can retain the source benchmark's pinned version.
      if (teamId) {
        const benchmark = await new BenchmarkRepository(this.db, this.orgId).findById(benchmarkId);
        if (benchmark?.teamId?.equals(teamId) && benchmark.datasetId &&
            benchmark.copiedFrom?.benchmarkDatasetId === benchmark.datasetId.toString() &&
            !byId.has(benchmark.datasetId.toString())) {
          const attached = await this.repo.findById(benchmark.datasetId);
          if (attached?.scope === "benchmark" && attached.status === "active" && attached.teamId?.equals(teamId)) {
            byId.set(attached._id.toString(), attached);
          }
        }
      }
      return [...byId.values()].sort(
        (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
      );
    }
    if (presetId) {
      return this.listDatasetsForWorkspace(presetId, teamId);
    }
    if (projectId) {
      return this.repo.findByProject(projectId);
    }
    if (teamId) {
      const team = await this.repo.findByTeam(teamId);
      const org = await this.repo.findOrgScoped();
      const byId = new Map<string, GoldenDatasetDocument>();
      for (const d of [...team, ...org]) {
        byId.set(d._id.toString(), d);
      }
      return [...byId.values()].sort(
        (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
      );
    }
    return this.repo.findAll();
  }

  /** Datasets visible in a workspace (org + team + benchmark-scoped under workspace). */
  async listDatasetsForWorkspace(
    presetId: ObjectId,
    teamId?: ObjectId,
  ): Promise<GoldenDatasetDocument[]> {
    const evalRepo = new BenchmarkRepository(this.db, this.orgId);
    const benchmarks = await evalRepo.findByPreset(presetId);

    const datasetIds = new Set<string>();
    for (const benchmark of benchmarks) {
      if (benchmark.canonicalDataset?.datasetId) {
        datasetIds.add(benchmark.canonicalDataset.datasetId.toString());
      }
      if (benchmark.datasetId) {
        datasetIds.add(benchmark.datasetId.toString());
      }
    }

    const presetScoped = await this.repo.findByPreset(presetId);
    const results: GoldenDatasetDocument[] = [...presetScoped];

    if (teamId) {
      const teamAndOrg = await this.listDatasets(teamId, undefined, undefined);
      for (const d of teamAndOrg) {
        results.push(d);
      }
    }

    for (const idStr of datasetIds) {
      const dataset = await this.repo.findById(new ObjectId(idStr));
      if (dataset) results.push(dataset);
    }

    const byId = new Map<string, GoldenDatasetDocument>();
    for (const d of results) {
      byId.set(d._id.toString(), d);
    }
    return [...byId.values()].sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
  }

  async getVersionSamples(
    datasetId: ObjectId,
    version: number,
    skip: number,
    limit: number,
  ): Promise<{
    samples: GoldenDatasetSample[];
    total: number;
    version: number;
    metadata: GoldenDatasetVersionDocument["metadata"];
  }> {
    const dataset = await this.repo.findById(datasetId);
    if (!dataset) {
      throw new DatasetNotFoundError(datasetId.toString());
    }

    const versionRef = dataset.versions.find((v) => v.version === version);
    if (!versionRef) {
      throw new DatasetNotFoundError(
        `Version ${version} of dataset "${datasetId}"`,
      );
    }

    const versionDoc = await this.repo.getVersion(versionRef.versionId);
    if (!versionDoc) {
      throw new DatasetNotFoundError(
        `Version document for version ${version}`,
      );
    }

    const { samples, total } = await this.repo.getVersionSamples(
      versionRef.versionId,
      skip,
      limit,
    );

    const presented = samples.map(presentSample);
    let profile: DatasetProfile | null = null;
    try {
      profile = profileSamples(versionDoc.samples.map(presentSample));
    } catch {
      profile = null;
    }
    const reviewStatus = versionDoc.metadata.reviewStatus ?? profile?.reviewStatus ?? "reviewed";
    return {
      samples: presented,
      total,
      version: versionDoc.version,
      metadata: {
        ...versionDoc.metadata,
        ...(profile
          ? {
              family: versionDoc.metadata.family ?? profile.family,
              turnMode: versionDoc.metadata.turnMode ?? profile.turnMode,
              sourceDialect: versionDoc.metadata.sourceDialect ?? profile.sourceDialect,
            }
          : {}),
        reviewStatus,
        warnings: datasetQualityWarnings(versionDoc.samples, reviewStatus),
        unreviewedCases: unreviewedCaseCount(versionDoc.samples),
      },
    };
  }

  /**
   * Saves a person's labels on one case of the current version: the corrected expected value,
   * and the case counts as reviewed. Labelling edits the version in place, like marking an import
   * reviewed: it finishes the version's cases rather than starting a new version for each one.
   */
  async labelCase(
    datasetId: ObjectId,
    caseId: string,
    expectedValue: JsonValue,
    ctx: DatasetContext,
  ): Promise<GoldenDatasetSample> {
    const dataset = await this.repo.findById(datasetId);
    if (!dataset) throw new DatasetNotFoundError(datasetId.toString());
    const versionRef = dataset.versions.find((version) => version.version === dataset.currentVersion);
    const versionDoc = versionRef ? await this.repo.getVersion(versionRef.versionId) : null;
    const before = versionDoc?.samples.find((sample) => sample.id === caseId);
    if (!versionRef || !before) throw new DatasetNotFoundError(`Case "${caseId}" in dataset "${datasetId}"`);
    if (!GoldenDatasetService.isJsonValue(expectedValue)) throw new DatasetFormatError("The expected value must be JSON-safe");
    const { reviewed: _reviewed, ...rest } = before;
    const after: GoldenDatasetSample = { ...rest, expected: { type: "equals", value: expectedValue } };
    if (!(await this.repo.replaceVersionSample(versionRef.versionId, after))) {
      throw new DatasetNotFoundError(`Case "${caseId}" in dataset "${datasetId}"`);
    }
    // The new expected value is text a person typed, so the version is scanned again.
    const rescanned = keepAcknowledgement(
      versionDoc!.metadata.piiScan,
      scanSamples(versionDoc!.samples.map((sample) => (sample.id === caseId ? after : sample))),
    );
    await this.repo.setVersionPiiScan(datasetId, versionRef.versionId, rescanned);
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.update",
        resourceType: "dataset",
        resourceId: datasetId,
        before: { caseId, version: dataset.currentVersion, expected: before.expected, reviewed: before.reviewed ?? true },
        after: { caseId, version: dataset.currentVersion, expected: after.expected, reviewed: true },
        headers: ctx.headers,
      }),
    );
    return after;
  }

  // ── PII ───────────────────────────────────────────────────────────

  /**
   * The current version's PII scan. A version stored before scanning existed is scanned now and
   * the result saved, so policy checks never see "not scanned" for a version that has cases.
   */
  async currentPiiScan(datasetId: ObjectId, version?: number): Promise<{ dataset: GoldenDatasetDocument; version: GoldenDatasetVersionDocument; scan: DatasetPiiScan }> {
    const dataset = await this.repo.findById(datasetId);
    if (!dataset) throw new DatasetNotFoundError(datasetId.toString());
    const versionDoc = await this.repo.getVersionByNumber(datasetId, version ?? dataset.currentVersion);
    if (!versionDoc) throw new DatasetNotFoundError(`Version ${version ?? dataset.currentVersion} of dataset "${datasetId}"`);
    let scan = versionDoc.metadata.piiScan;
    if (!scan) {
      scan = scanSamples(versionDoc.samples);
      await this.repo.setVersionPiiScan(datasetId, versionDoc._id, scan);
    }
    return { dataset, version: versionDoc, scan };
  }

  /** A new version with every finding replaced by a token such as [EMAIL]. */
  async maskPii(datasetId: ObjectId, ctx: DatasetContext): Promise<GoldenDatasetDocument> {
    const { dataset, version, scan } = await this.currentPiiScan(datasetId);
    if (scan.status === "clean" || scan.status === "masked") throw new DatasetFormatError("This version has no personal data to mask.");
    const masked = version.samples.map((sample) => maskSample(sample).sample);
    const updated = await this.createVersion(datasetId, masked, dataset.format, ctx, {
      piiDerived: { version: version.version, action: "mask" },
    });
    await this.logPii(ctx, datasetId, "dataset.pii_mask", { fromVersion: version.version, toVersion: updated.currentVersion, totals: scan.totals });
    return updated;
  }

  /** A new version without the cases that hold personal data. */
  async excludePiiCases(datasetId: ObjectId, ctx: DatasetContext): Promise<GoldenDatasetDocument> {
    const { dataset, version, scan } = await this.currentPiiScan(datasetId);
    if (scan.status === "clean" || scan.status === "masked") throw new DatasetFormatError("No cases hold personal data.");
    // Scan each case afresh: stored findings are capped, and every affected case must go.
    const affected = new Set(version.samples.filter((sample) => maskSample(sample).findings.length > 0).map((sample) => sample.id));
    const kept = version.samples.filter((sample) => !affected.has(sample.id));
    if (kept.length === 0) throw new DatasetFormatError("Every case holds personal data, so excluding them would leave the dataset empty. Mask it instead.");
    const updated = await this.createVersion(datasetId, kept, dataset.format, ctx, {
      piiDerived: { version: version.version, action: "exclude" },
    });
    await this.logPii(ctx, datasetId, "dataset.pii_exclude", {
      fromVersion: version.version,
      toVersion: updated.currentVersion,
      excludedCases: affected.size,
    });
    return updated;
  }

  /** Accepts the current version's findings with a written reason, without changing any case. */
  async acknowledgePii(datasetId: ObjectId, justification: string, ctx: DatasetContext): Promise<DatasetPiiScan> {
    const reason = justification.trim();
    if (reason.length < 20) throw new DatasetFormatError("Explain in at least 20 characters why this personal data can stay.");
    const { version, scan } = await this.currentPiiScan(datasetId);
    if (scan.status !== "findings") throw new DatasetFormatError("There are no open findings to acknowledge.");
    const acknowledged: DatasetPiiScan = {
      ...scan,
      status: "acknowledged",
      acknowledged: { by: ctx.actorId, at: new Date(), justification: reason.slice(0, 2000) },
    };
    await this.repo.setVersionPiiScan(datasetId, version._id, acknowledged);
    await this.logPii(ctx, datasetId, "dataset.pii_acknowledge", { version: version.version, totals: scan.totals, justification: acknowledged.acknowledged!.justification });
    return acknowledged;
  }

  private async logPii(
    ctx: DatasetContext,
    datasetId: ObjectId,
    action: "dataset.pii_mask" | "dataset.pii_exclude" | "dataset.pii_acknowledge",
    after: Record<string, unknown>,
  ) {
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action,
        resourceType: "dataset",
        resourceId: datasetId,
        after,
        headers: ctx.headers,
      }),
    );
  }

  /** A new version holding the current cases plus `samples`. Ids already in the dataset are refused. */
  async appendSamples(
    datasetId: ObjectId,
    samples: GoldenDatasetSample[],
    ctx: DatasetContext,
  ): Promise<GoldenDatasetDocument> {
    const dataset = await this.repo.findById(datasetId);
    if (!dataset) throw new DatasetNotFoundError(datasetId.toString());
    const current = dataset.currentVersion > 0
      ? (await this.repo.getVersionByNumber(datasetId, dataset.currentVersion))?.samples ?? []
      : [];
    const ids = new Set(current.map((sample) => sample.id));
    const clash = samples.find((sample) => ids.has(sample.id));
    if (clash) throw new DatasetFormatError(`The dataset already has a case with id "${clash.id}"`);
    return this.createVersion(datasetId, [...current, ...samples], dataset.format, ctx);
  }

  async createVersion(
    datasetId: ObjectId,
    samples: GoldenDatasetSample[],
    format: DatasetFormat,
    ctx: DatasetContext,
    options: { piiDerived?: NonNullable<DatasetPiiScan["derivedFrom"]> } = {},
  ): Promise<GoldenDatasetDocument> {
    const dataset = await this.repo.findById(datasetId);
    if (!dataset) {
      throw new DatasetNotFoundError(datasetId.toString());
    }

    const storageSizeMb = this.estimateStorageMb(samples);
    await this.checkStorageLimit(storageSizeMb, {
      isSampleDataset: Boolean(dataset.isSample),
    });

    const nextVersion = dataset.currentVersion + 1;
    const prepared = GoldenDatasetService.prepareStoredSamples(samples);
    const metadata = this.computeMetadata(prepared.samples, prepared.profile);
    if (options.piiDerived && metadata.piiScan) {
      const masked = options.piiDerived.action === "mask" && metadata.piiScan.status === "clean";
      metadata.piiScan = { ...metadata.piiScan, status: masked ? "masked" : metadata.piiScan.status, derivedFrom: options.piiDerived };
    }

    const versionDoc = await this.repo.createVersion({
      datasetId: dataset._id,
      organizationId: this.orgId,
      version: nextVersion,
      samples: prepared.samples,
      metadata,
      storageSizeMb,
      status: "ready",
      createdBy: ctx.actorId,
      createdAt: new Date(),
    });

    const versionRef: DatasetVersionRef = {
      version: nextVersion,
      versionId: versionDoc._id,
      sampleCount: metadata.sampleCount,
      storageSizeMb,
      status: "ready",
      ...(metadata.piiScan ? { piiStatus: metadata.piiScan.status } : {}),
      createdBy: ctx.actorId,
      createdAt: versionDoc.createdAt,
    };

    const updated = await this.repo.pushVersion(dataset._id, versionRef);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.update",
        resourceType: "dataset",
        resourceId: dataset._id,
        before: { currentVersion: dataset.currentVersion },
        after: { currentVersion: nextVersion, format },
        headers: ctx.headers,
      }),
    );

    if (!updated) {
      throw new DatasetNotFoundError(datasetId.toString());
    }
    return updated;
  }

  async updateDataset(
    datasetId: ObjectId,
    input: UpdateDatasetInput,
    ctx: DatasetContext,
  ): Promise<GoldenDatasetDocument> {
    const before = await this.repo.findById(datasetId);
    if (!before) {
      throw new DatasetNotFoundError(datasetId.toString());
    }

    if (input.name !== undefined && input.name !== before.name) {
      // Names are unique within the dataset's sharing scope, as when it was created.
      const existing = await this.repo.findByNameInScope(before.scope, input.name, {
        teamId: before.teamId,
        benchmarkId: before.benchmarkId,
      });
      if (existing && !existing._id.equals(datasetId)) {
        throw new DatasetNameConflictError(input.name);
      }
    }

    if (input.reviewStatus === "reviewed") {
      await this.repo.markCurrentVersionReviewed(before);
    }
    const updated = await this.repo.update(datasetId, input);
    if (!updated) {
      throw new DatasetNotFoundError(datasetId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.update",
        resourceType: "dataset",
        resourceId: datasetId,
        before: before as unknown as Record<string, unknown>,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );

    return updated;
  }

  async deleteDataset(
    datasetId: ObjectId,
    ctx: DatasetContext,
  ): Promise<void> {
    const dataset = await this.repo.findById(datasetId);
    if (!dataset) {
      throw new DatasetNotFoundError(datasetId.toString());
    }

    // Check if any benchmarks reference this dataset (placeholder for future benchmark module)
    const evalCount = await this.db
      .collection("benchmarks")
      .countDocuments({ datasetId: dataset._id, status: { $ne: "deleted" } })
      .catch(() => 0);

    if (evalCount > 0) {
      throw new DatasetInUseError(datasetId.toString());
    }

    await this.repo.deleteVersionsByDataset(datasetId);
    const deleted = await this.repo.delete(datasetId);
    if (!deleted) {
      throw new DatasetNotFoundError(datasetId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "dataset.delete",
        resourceType: "dataset",
        resourceId: datasetId,
        before: dataset as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  // ── Validation helpers ────────────────────────────────────────────

  /**
   * `source` names what the rows are when it can't be told from their columns. Production logs
   * share column names with Ragas exports, so the user picks them explicitly.
   */
  static parseSamples(
    data: unknown,
    format: DatasetFormat,
    source?: DatasetImportSource,
  ): GoldenDatasetSample[] {
    if (format === "json") {
      return GoldenDatasetService.parseJsonSamples(data, source);
    }
    if (format === "jsonl") {
      return GoldenDatasetService.parseJsonlSamples(data, source);
    }
    if (format === "csv") {
      return GoldenDatasetService.parseCsvSamples(data, source);
    }
    throw new DatasetFormatError(`Unsupported format: ${format}`);
  }

  private static parseJsonSamples(data: unknown, source?: DatasetImportSource): GoldenDatasetSample[] {
    if (!Array.isArray(data)) {
      throw new DatasetFormatError(
        "JSON data must be an array of canonical test-case objects",
      );
    }
    return GoldenDatasetService.parseRowObjects(data, (index) => `JSON row ${index + 1}`, source);
  }

  private static parseJsonlSamples(data: unknown, source?: DatasetImportSource): GoldenDatasetSample[] {
    if (typeof data !== "string") {
      throw new DatasetFormatError("JSONL data must be a string");
    }

    const rows: unknown[] = [];
    const lineNumbers: number[] = [];
    for (const [index, line] of data.split(/\r?\n/).entries()) {
      if (line.trim() === "") continue;
      try {
        rows.push(JSON.parse(line));
        lineNumbers.push(index + 1);
      } catch {
        throw new DatasetFormatError(`JSONL line ${index + 1}: invalid JSON`);
      }
    }
    return GoldenDatasetService.parseRowObjects(rows, (index) => `JSONL line ${lineNumbers[index]}`, source);
  }

  private static parseRowObjects(
    rows: unknown[],
    label: (index: number) => string,
    source?: DatasetImportSource,
  ): GoldenDatasetSample[] {
    const dialect = source ?? detectDialect(rows);
    if (dialect === "deepeval" || dialect === "ragas" || dialect === "production_logs") {
      try {
        return importDialectRows(rows, dialect);
      } catch (error) {
        if (error instanceof DatasetFormatError) throw error;
        throw new DatasetFormatError(error instanceof Error ? error.message : "invalid dataset");
      }
    }
    const samples = GoldenDatasetService.validateRows(rows, label);
    try {
      profileSamples(samples);
    } catch (error) {
      const detail = error instanceof DatasetProfileError ? error.message : "invalid dataset";
      throw new DatasetFormatError(detail);
    }
    return samples;
  }

  private static parseCsvSamples(data: unknown, source?: DatasetImportSource): GoldenDatasetSample[] {
    if (typeof data !== "string") {
      throw new DatasetFormatError("CSV data must be a string");
    }

    const rows = GoldenDatasetService.parseCsv(data);
    if (rows.length < 2) {
      throw new DatasetFormatError(
        "CSV must have a header row and at least one data row",
      );
    }

    const header = rows[0].map((value) => value.trim());
    const allowedColumns = new Set([
      "id", "kind", "input", "context", "expected", "environment",
      "metadata", "tags", "sourceFile",
    ]);
    const canonicalHeader =
      new Set(header).size === header.length && header.every((column) => allowedColumns.has(column));
    if (!canonicalHeader || source) {
      return GoldenDatasetService.parseDialectCsv(header, rows.slice(1), source);
    }
    const requiredColumns = ["id", "kind", "input", "expected", "environment", "metadata", "tags"];
    for (const column of requiredColumns) {
      if (!header.includes(column)) {
        throw new DatasetFormatError(`CSV header is missing required "${column}" column`);
      }
    }

    const objects = rows.slice(1).map((row, index) => {
      if (row.length !== header.length) {
        throw new DatasetFormatError(`CSV row ${index + 2}: expected ${header.length} columns, found ${row.length}`);
      }
      const item: Record<string, unknown> = {};
      for (const [columnIndex, column] of header.entries()) {
        const value = row[columnIndex];
        if (column === "id" || column === "kind" || column === "sourceFile") {
          item[column] = value;
        } else if (column === "context" && value.trim() === "") {
          continue;
        } else {
          try {
            item[column] = JSON.parse(value);
          } catch {
            throw new DatasetFormatError(`CSV row ${index + 2}: "${column}" must contain valid JSON`);
          }
        }
      }
      return item;
    });
    return GoldenDatasetService.parseRowObjects(objects, (index) => `CSV row ${index + 2}`);
  }

  private static parseDialectCsv(
    header: string[],
    dataRows: string[][],
    source?: DatasetImportSource,
  ): GoldenDatasetSample[] {
    const objects = dataRows.map((row, index) => {
      if (row.length !== header.length) {
        throw new DatasetFormatError(`CSV row ${index + 2}: expected ${header.length} columns, found ${row.length}`);
      }
      const item: Record<string, unknown> = {};
      for (const [columnIndex, column] of header.entries()) {
        item[column] = dialectCell(column, row[columnIndex] ?? "");
      }
      return item;
    });
    return GoldenDatasetService.parseRowObjects(objects, (index) => `CSV row ${index + 2}`, source);
  }

  private static validateRows(rows: unknown[], label: (index: number) => string): GoldenDatasetSample[] {
    if (rows.length === 0) throw new DatasetFormatError("Dataset must contain at least one test case");
    const ids = new Set<string>();
    return rows.map((row, index) => {
      try {
        const sample = GoldenDatasetService.validateSample(row);
        if (ids.has(sample.id)) throw new Error(`duplicate id "${sample.id}"`);
        ids.add(sample.id);
        return sample;
      } catch (error) {
        const detail = error instanceof Error ? error.message : "invalid test case";
        throw new DatasetFormatError(`${label(index)}: ${detail}`);
      }
    });
  }

  private static validateSample(value: unknown): GoldenDatasetSample {
    if (!GoldenDatasetService.isPlainObject(value)) throw new Error("must be an object");
    const allowed = new Set([
      "id", "kind", "input", "context", "expected", "environment", "metadata", "tags", "sourceFile",
      "scenario", "reference", "referenceContexts", "expectedTools", "expectedOutcome", "expectedLabels",
      "rubric", "answerable", "questionType", "sourceDialect", "observation", "files", "reviewed",
    ]);
    for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`unknown field "${key}"`);
    const required = ["id", "kind", "input", "expected", "environment", "metadata", "tags"];
    for (const key of required) if (!(key in value)) throw new Error(`missing required field "${key}"`);
    if (typeof value.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value.id)) {
      throw new Error('"id" must be a stable identifier using letters, numbers, ".", "_", ":", or "-"');
    }
    if (!GOLDEN_DATASET_CASE_KINDS.includes(value.kind as GoldenDatasetCaseKind)) {
      throw new Error(`"kind" must be one of ${GOLDEN_DATASET_CASE_KINDS.join(", ")}`);
    }
    if (!GoldenDatasetService.isJsonValue(value.input)) throw new Error('"input" must be JSON-safe');
    if (value.context !== undefined && !GoldenDatasetService.isJsonValue(value.context)) throw new Error('"context" must be JSON-safe');
    if (!GoldenDatasetService.isPlainObject(value.environment) || !GoldenDatasetService.isJsonValue(value.environment)) throw new Error('"environment" must be a JSON object');
    if (!GoldenDatasetService.isPlainObject(value.metadata) || !GoldenDatasetService.isJsonValue(value.metadata)) throw new Error('"metadata" must be a JSON object');
    if (!Array.isArray(value.tags) || !value.tags.every((tag) => typeof tag === "string" && tag.trim() !== "")) throw new Error('"tags" must be an array of non-empty strings');
    if (value.sourceFile !== undefined && (typeof value.sourceFile !== "string" || value.sourceFile.trim() === "")) throw new Error('"sourceFile" must be a non-empty string');
    if (value.kind === "retrieval") GoldenDatasetService.validateRetrievalCase(value);
    const optional = GoldenDatasetService.optionalSampleFields(value);
    return {
      id: value.id,
      kind: value.kind as GoldenDatasetCaseKind,
      input: value.input as JsonValue,
      ...(value.context !== undefined ? { context: value.context as JsonValue } : {}),
      expected: GoldenDatasetService.validateExpected(value.expected),
      environment: value.environment as JsonObject,
      metadata: value.metadata as JsonObject,
      tags: value.tags,
      ...(value.sourceFile !== undefined ? { sourceFile: value.sourceFile } : {}),
      ...optional,
    };
  }

  /** Same rules the runner applies (dataset_normalizer.py), so a bad file fails on import, not mid-run. */
  private static validateRetrievalCase(value: Record<string, unknown>): void {
    const input = value.input;
    if (!GoldenDatasetService.isPlainObject(input) || typeof input.query !== "string" || !input.query.trim()) {
      throw new Error('a retrieval case needs "input.query"');
    }
    const context = value.context;
    const corpus = GoldenDatasetService.isPlainObject(context) ? context.corpus : undefined;
    if (!Array.isArray(corpus) || corpus.length === 0) throw new Error('a retrieval case needs "context.corpus" documents');
    const ids = new Set<string>();
    for (const document of corpus) {
      const id = GoldenDatasetService.isPlainObject(document) ? document.id : undefined;
      const text = GoldenDatasetService.isPlainObject(document) ? document.text : undefined;
      if (typeof id !== "string" || !id || typeof text !== "string" || !text.trim()) {
        throw new Error('each "context.corpus" document needs an "id" and "text"');
      }
      if (ids.has(id)) throw new Error(`corpus document id "${id}" is repeated`);
      ids.add(id);
    }
    const expected = value.expected;
    const expectedValue = GoldenDatasetService.isPlainObject(expected) && expected.type === "equals" ? expected.value : undefined;
    const relevant = GoldenDatasetService.isPlainObject(expectedValue) ? expectedValue.relevant_ids : undefined;
    if (!Array.isArray(relevant) || relevant.length === 0 || !relevant.every((id) => typeof id === "string" && ids.has(id))) {
      throw new Error('a retrieval case expects { "type": "equals", "value": { "relevant_ids": [...] } } using corpus ids');
    }
  }

  private static optionalSampleFields(value: Record<string, unknown>): Partial<GoldenDatasetSample> {
    const extra: Partial<GoldenDatasetSample> = {};
    if (value.scenario !== undefined) {
      if (typeof value.scenario !== "string" || !value.scenario.trim()) throw new Error('"scenario" must be a non-empty string');
      extra.scenario = value.scenario;
    }
    if (value.reference !== undefined) {
      if (typeof value.reference !== "string" || !value.reference.trim()) throw new Error('"reference" must be a non-empty string');
      extra.reference = value.reference;
    }
    if (value.referenceContexts !== undefined) {
      if (!Array.isArray(value.referenceContexts) || !value.referenceContexts.every((item) => typeof item === "string")) {
        throw new Error('"referenceContexts" must be an array of strings');
      }
      extra.referenceContexts = value.referenceContexts;
    }
    if (value.expectedTools !== undefined) extra.expectedTools = GoldenDatasetService.validateTools(value.expectedTools);
    if (value.expectedOutcome !== undefined) {
      if (typeof value.expectedOutcome !== "string" || !value.expectedOutcome.trim()) throw new Error('"expectedOutcome" must be a non-empty string');
      extra.expectedOutcome = value.expectedOutcome;
    }
    if (value.expectedLabels !== undefined) {
      if (!GoldenDatasetService.isPlainObject(value.expectedLabels) || !Object.values(value.expectedLabels).every((item) => typeof item === "string")) {
        throw new Error('"expectedLabels" must be an object of strings');
      }
      extra.expectedLabels = value.expectedLabels as Record<string, string>;
    }
    if (value.rubric !== undefined) {
      if (typeof value.rubric !== "string" || !value.rubric.trim()) throw new Error('"rubric" must be a non-empty string');
      extra.rubric = value.rubric;
    }
    if (value.answerable !== undefined) {
      if (typeof value.answerable !== "boolean") throw new Error('"answerable" must be a boolean');
      extra.answerable = value.answerable;
    }
    if (value.questionType !== undefined) {
      if (!DATASET_QUESTION_TYPES.includes(value.questionType as DatasetQuestionType)) {
        throw new Error(`"questionType" must be one of ${DATASET_QUESTION_TYPES.join(", ")}`);
      }
      extra.questionType = value.questionType as DatasetQuestionType;
    }
    if (value.sourceDialect !== undefined) {
      if (value.sourceDialect !== "wisestack" && value.sourceDialect !== "deepeval" && value.sourceDialect !== "ragas") {
        throw new Error('"sourceDialect" must be wisestack, deepeval, or ragas');
      }
      extra.sourceDialect = value.sourceDialect;
    }
    if (value.observation !== undefined) extra.observation = GoldenDatasetService.validateObservation(value.observation);
    if (value.files !== undefined) {
      const files = parseCaseFiles(value.files);
      if ("error" in files) throw new Error(files.error);
      if (files.length > 0) extra.files = files;
    }
    if (value.reviewed !== undefined) {
      if (typeof value.reviewed !== "boolean") throw new Error('"reviewed" must be a boolean');
      if (!value.reviewed) extra.reviewed = false;
    }
    return extra;
  }

  private static validateTools(value: unknown): DatasetToolRef[] {
    if (!Array.isArray(value) || value.length === 0) throw new Error('"expectedTools" must be a non-empty array');
    return value.map((item) => {
      if (!GoldenDatasetService.isPlainObject(item) || typeof item.name !== "string" || !item.name.trim()) {
        throw new Error('"expectedTools" entries need a name');
      }
      return {
        name: item.name,
        ...(item.arguments !== undefined && GoldenDatasetService.isPlainObject(item.arguments)
          ? { arguments: item.arguments as JsonObject }
          : {}),
      };
    });
  }

  private static validateObservation(value: unknown): FrozenObservation {
    if (!GoldenDatasetService.isPlainObject(value)) throw new Error('"observation" must be an object');
    const observation: FrozenObservation = {};
    if (value.response !== undefined) {
      if (typeof value.response !== "string") throw new Error('"observation.response" must be a string');
      observation.response = value.response;
    }
    if (value.retrievedContexts !== undefined) {
      if (!Array.isArray(value.retrievedContexts) || !value.retrievedContexts.every((item) => typeof item === "string")) {
        throw new Error('"observation.retrievedContexts" must be an array of strings');
      }
      observation.retrievedContexts = value.retrievedContexts;
    }
    if (value.toolsCalled !== undefined) observation.toolsCalled = GoldenDatasetService.validateTools(value.toolsCalled);
    if (value.turns !== undefined) {
      if (!Array.isArray(value.turns)) throw new Error('"observation.turns" must be an array');
      observation.turns = value.turns.map((turn) => {
        if (!GoldenDatasetService.isPlainObject(turn) || typeof turn.role !== "string" || typeof turn.content !== "string") {
          throw new Error('"observation.turns" entries need role and content');
        }
        return { role: turn.role, content: turn.content } satisfies DatasetTurn;
      });
    }
    return observation;
  }

  static prepareStoredSamples(samples: GoldenDatasetSample[]): { samples: GoldenDatasetSample[]; profile: DatasetProfile } {
    const profile = profileSamples(samples);
    const stored = samples.map((sample) => {
      const { sourceDialect: _dialect, ...rest } = sample;
      return rest;
    });
    return { samples: stored, profile };
  }

  private static validateExpected(value: unknown): ExpectedAssertion {
    if (!GoldenDatasetService.isPlainObject(value) || typeof value.type !== "string") throw new Error('"expected" must be an assertion object with a type');
    if (value.type === "equals" && GoldenDatasetService.isJsonValue(value.value) && Object.keys(value).length === 2) return { type: "equals", value: value.value };
    if (value.type === "contains" && (typeof value.value === "string" || (Array.isArray(value.value) && value.value.every((item) => typeof item === "string"))) && Object.keys(value).length === 2) return { type: "contains", value: value.value };
    if (value.type === "matches" && typeof value.pattern === "string" && value.pattern !== "" && (value.flags === undefined || typeof value.flags === "string") && Object.keys(value).every((key) => ["type", "pattern", "flags"].includes(key))) {
      try { new RegExp(value.pattern, value.flags); } catch { throw new Error('"expected" matches assertion has an invalid regular expression'); }
      return value.flags === undefined ? { type: "matches", pattern: value.pattern } : { type: "matches", pattern: value.pattern, flags: value.flags };
    }
    if (value.type === "json_schema" && GoldenDatasetService.isPlainObject(value.schema) && GoldenDatasetService.isJsonValue(value.schema) && Object.keys(value).length === 2) return { type: "json_schema", schema: value.schema };
    throw new Error('"expected" must be a valid equals, contains, matches, or json_schema assertion');
  }

  private static isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
  }

  private static isJsonValue(value: unknown, ancestors = new Set<object>()): value is JsonValue {
    if (value === null || typeof value === "string" || typeof value === "boolean") return true;
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value !== "object" || value === null) return false;
    if (ancestors.has(value)) return false;
    ancestors.add(value);
    const values = Array.isArray(value)
      ? value
      : GoldenDatasetService.isPlainObject(value)
        ? Object.values(value)
        : null;
    const valid = values !== null && values.every((item) => GoldenDatasetService.isJsonValue(item, ancestors));
    ancestors.delete(value);
    return valid;
  }

  private static parseCsv(data: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let value = "";
    let quoted = false;
    let quoteClosed = false;
    for (let index = 0; index < data.length; index++) {
      const char = data[index];
      if (char === '"') {
        if (quoted && data[index + 1] === '"') { value += '"'; index++; }
        else if (quoted) { quoted = false; quoteClosed = true; }
        else if (value === "") quoted = true;
        else throw new DatasetFormatError("CSV contains an unexpected quote");
      } else if (char === "," && !quoted) { row.push(value); value = ""; quoteClosed = false; }
      else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && data[index + 1] === "\n") index++;
        row.push(value);
        if (row.some((cell) => cell !== "")) rows.push(row);
        row = []; value = ""; quoteClosed = false;
      } else if (quoteClosed) {
        throw new DatasetFormatError("CSV contains characters after a quoted field");
      } else value += char;
    }
    if (quoted) throw new DatasetFormatError("CSV contains an unclosed quoted field");
    row.push(value);
    if (row.some((cell) => cell !== "")) rows.push(row);
    return rows;
  }

  // ── Private helpers ───────────────────────────────────────────────

  private computeMetadata(
    samples: GoldenDatasetSample[],
    profile?: DatasetProfile,
  ): GoldenDatasetVersionDocument["metadata"] {
    const sampleCount = samples.length;
    const totalInputLen = samples.reduce(
      (total, sample) => total + JSON.stringify(sample.input).length,
      0,
    );
    const totalOutputLen = samples.reduce(
      (total, sample) => total + JSON.stringify(sample.expected).length,
      0,
    );
    const resolved = profile ?? profileSamples(samples);

    return {
      sampleCount,
      avgInputLength: sampleCount > 0 ? Math.round(totalInputLen / sampleCount) : 0,
      avgOutputLength: sampleCount > 0 ? Math.round(totalOutputLen / sampleCount) : 0,
      family: resolved.family,
      turnMode: resolved.turnMode,
      sourceDialect: resolved.sourceDialect,
      reviewStatus: resolved.reviewStatus,
      warnings: resolved.warnings,
      piiScan: scanSamples(samples),
    };
  }

  private estimateStorageMb(samples: GoldenDatasetSample[]): number {
    const bytes = samples.reduce(
      (total, sample) => total + Buffer.byteLength(JSON.stringify(sample), "utf8"),
      0,
    );

    // Add ~30% overhead for MongoDB BSON encoding + document structure
    return parseFloat(((bytes * 1.3) / (1024 * 1024)).toFixed(3));
  }

  /**
   * Example slices have their own allowance and do not use the free sample slot
   * or the plan dataset cap. Free tier: dataset limit 0 for uploads, plus
   * TIER_SAMPLE_DATASET_CARVEOUT gallery imports. Paid tiers: other datasets
   * are capped by plan.
   */
  private async checkDatasetLimitForCreate(
    isSample: boolean,
    sampleId?: string,
  ): Promise<void> {
    if (isExampleSliceSampleId(sampleId)) {
      const existing = await this.repo.countExampleSlices();
      if (existing >= EXAMPLE_SLICE_SAMPLE_IDS.length) {
        throw new DatasetLimitError(EXAMPLE_SLICE_SAMPLE_IDS.length);
      }
      return;
    }

    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = org.plan as OrganizationPlan;
    const regularLimit = TIER_DATASET_LIMITS[plan];

    if (regularLimit === -1) return;

    const totalCount = await this.repo.countByOrg();
    const sampleCount = await this.repo.countSampleDatasets();

    if (plan === "free" && isSample) {
      const bonus = TIER_SAMPLE_DATASET_CARVEOUT[plan];
      if (sampleCount >= bonus) {
        throw new DatasetLimitError(regularLimit);
      }
      return;
    }

    if (totalCount >= regularLimit) {
      throw new DatasetLimitError(regularLimit);
    }
  }

  private async checkStorageLimit(
    additionalMb: number,
    opts?: { isSampleDataset?: boolean },
  ): Promise<void> {
    const org = await this.db
      .collection("organizations")
      .findOne({ _id: this.orgId });

    if (!org) return;

    const plan = normalizeOrganizationPlan(org.plan as string);
    let limitMb = TIER_DATASET_STORAGE_LIMITS[plan];

    if (
      limitMb === 0 &&
      opts?.isSampleDataset === true &&
      plan === "free" &&
      additionalMb <= 2
    ) {
      limitMb = 2;
    }

    if (limitMb === -1) return;

    const currentMb = await this.repo.totalStorageMb();
    if (currentMb + additionalMb <= limitMb) return;

    const overageResult = await tryChargeStorageOverage(
      this.db,
      this.orgId,
      currentMb,
      additionalMb,
    );
    if (!overageResult.allowed) {
      throw new DatasetStorageLimitError(limitMb);
    }
  }
}

/**
 * After a rescan, an acknowledgement stands as long as nothing new turned up: no type has more
 * matches than when it was accepted.
 */
function keepAcknowledgement(previous: DatasetPiiScan | undefined, next: DatasetPiiScan): DatasetPiiScan {
  if (previous?.status !== "acknowledged" || next.status !== "findings") return next;
  const grew = (Object.keys(next.totals) as PiiType[]).some((type) => (next.totals[type] ?? 0) > (previous.totals[type] ?? 0));
  return grew ? next : { ...next, status: "acknowledged", acknowledged: previous.acknowledged };
}
