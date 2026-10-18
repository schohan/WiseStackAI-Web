import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import type { OrganizationPlan } from "../../../../modules/organization/organization.schema";
import { normalizeOrganizationPlan } from "../../../../modules/organization/organization.schema";
import { tryChargeStorageOverage } from "../../../billing/workflows/accounts/storage-overage";
import { GoldenDatasetRepository } from "./golden-dataset.repository";
import { PresetRepository } from "../../../../modules/presets/preset.repository";
import { EvaluationRepository } from "../../../evaluations/workflows/runs/evaluation.repository";
import {
  TIER_DATASET_LIMITS,
  TIER_DATASET_STORAGE_LIMITS,
  TIER_SAMPLE_DATASET_CARVEOUT,
  type GoldenDatasetDocument,
  type GoldenDatasetVersionDocument,
  type GoldenDatasetSample,
  type CreateDatasetInput,
  type UpdateDatasetInput,
  type DatasetFormat,
  type DatasetVersionRef,
  DatasetNotFoundError,
  DatasetNameConflictError,
  DatasetLimitError,
  DatasetStorageLimitError,
  DatasetInUseError,
  DatasetFormatError,
  SampleAlreadyImportedError,
} from "./golden-dataset.schema";
import {
  getCatalogEntry,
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
    if (input.scope === "evaluation" && !input.evaluationId) {
      throw new DatasetFormatError("evaluationId is required for evaluation-scoped datasets");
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
        evaluationId: input.evaluationId
          ? new ObjectId(input.evaluationId)
          : undefined,
      },
    );
    if (existing) {
      throw new DatasetNameConflictError(input.name);
    }

    await this.checkDatasetLimitForCreate(Boolean(input.isSample));

    const storageSizeMb = this.estimateStorageMb(samples);
    await this.checkStorageLimit(storageSizeMb, {
      isSampleDataset: Boolean(input.isSample),
    });

    const dataset = await this.repo.create(input, input.format, ctx.actorId);

    const metadata = this.computeMetadata(samples);
    const versionDoc = await this.repo.createVersion({
      datasetId: dataset._id,
      organizationId: this.orgId,
      version: 1,
      samples,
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

    const samples = await loadSampleRows(input.sampleId);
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
    };

    return this.createDataset(createInput, parsed, ctx);
  }

  async getDataset(
    datasetId: ObjectId,
  ): Promise<GoldenDatasetDocument | null> {
    return this.repo.findById(datasetId);
  }

  async listDatasets(
    teamId?: ObjectId,
    projectId?: ObjectId,
    presetId?: ObjectId,
    evaluationId?: ObjectId,
  ): Promise<GoldenDatasetDocument[]> {
    if (evaluationId) {
      const evalScoped = await this.repo.findByEvaluation(evaluationId);
      const team = teamId ? await this.repo.findByTeam(teamId) : [];
      const org = await this.repo.findOrgScoped();
      const byId = new Map<string, GoldenDatasetDocument>();
      for (const d of [...evalScoped, ...team, ...org]) {
        byId.set(d._id.toString(), d);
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

  /** Datasets visible in a workspace (org + team + evaluation-scoped under workspace). */
  async listDatasetsForWorkspace(
    presetId: ObjectId,
    teamId?: ObjectId,
  ): Promise<GoldenDatasetDocument[]> {
    const evalRepo = new EvaluationRepository(this.db, this.orgId);
    const evaluations = await evalRepo.findByPreset(presetId);

    const datasetIds = new Set<string>();
    for (const evaluation of evaluations) {
      if (evaluation.canonicalDataset?.datasetId) {
        datasetIds.add(evaluation.canonicalDataset.datasetId.toString());
      }
      if (evaluation.datasetId) {
        datasetIds.add(evaluation.datasetId.toString());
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

    return {
      samples,
      total,
      version: versionDoc.version,
      metadata: versionDoc.metadata,
    };
  }

  async createVersion(
    datasetId: ObjectId,
    samples: GoldenDatasetSample[],
    format: DatasetFormat,
    ctx: DatasetContext,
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
    const metadata = this.computeMetadata(samples);

    const versionDoc = await this.repo.createVersion({
      datasetId: dataset._id,
      organizationId: this.orgId,
      version: nextVersion,
      samples,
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
      const existing = await this.repo.findByNameInTeam(
        before.teamId,
        input.name,
      );
      if (existing && !existing._id.equals(datasetId)) {
        throw new DatasetNameConflictError(input.name);
      }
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

    // Check if any evaluations reference this dataset (placeholder for future evaluation module)
    const evalCount = await this.db
      .collection("evaluations")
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

  static parseSamples(
    data: unknown,
    format: DatasetFormat,
  ): GoldenDatasetSample[] {
    if (format === "json") {
      return GoldenDatasetService.parseJsonSamples(data);
    }
    if (format === "jsonl") {
      return GoldenDatasetService.parseJsonlSamples(data);
    }
    if (format === "csv") {
      return GoldenDatasetService.parseCsvSamples(data);
    }
    throw new DatasetFormatError(`Unsupported format: ${format}`);
  }

  private static parseOptionalSampleFields(
    item: Record<string, unknown>,
    index: number,
    sample: GoldenDatasetSample,
  ): void {
    if (item.evaluationCriteria !== undefined) {
      if (
        !Array.isArray(item.evaluationCriteria) ||
        !item.evaluationCriteria.every((c: unknown) => typeof c === "string")
      ) {
        throw new DatasetFormatError(
          `Sample at index ${index}: "evaluationCriteria" must be an array of strings`,
        );
      }
      sample.evaluationCriteria = item.evaluationCriteria as string[];
    }

    if (item.context !== undefined) {
      if (!Array.isArray(item.context) || !item.context.every((c) => typeof c === "string")) {
        throw new DatasetFormatError(
          `Sample at index ${index}: "context" must be an array of strings`,
        );
      }
      sample.context = item.context as string[];
    }

    if (item.sourceFile !== undefined) {
      if (typeof item.sourceFile !== "string") {
        throw new DatasetFormatError(
          `Sample at index ${index}: "sourceFile" must be a string`,
        );
      }
      sample.sourceFile = item.sourceFile;
    }
  }

  private static parseJsonSamples(data: unknown): GoldenDatasetSample[] {
    if (!Array.isArray(data)) {
      throw new DatasetFormatError(
        "JSON data must be an array of sample objects",
      );
    }

    const samples: GoldenDatasetSample[] = [];
    for (let i = 0; i < data.length; i++) {
      const item = data[i] as Record<string, unknown>;
      if (!item || typeof item !== "object") {
        throw new DatasetFormatError(`Sample at index ${i} is not an object`);
      }
      if (typeof item.input !== "string" || item.input.trim().length === 0) {
        throw new DatasetFormatError(
          `Sample at index ${i} must have a non-empty "input" string`,
        );
      }
      if (
        typeof item.expectedOutput !== "string" ||
        item.expectedOutput.trim().length === 0
      ) {
        throw new DatasetFormatError(
          `Sample at index ${i} must have a non-empty "expectedOutput" string`,
        );
      }

      const sample: GoldenDatasetSample = {
        input: item.input,
        expectedOutput: item.expectedOutput,
      };

      GoldenDatasetService.parseOptionalSampleFields(item, i, sample);

      samples.push(sample);
    }

    if (samples.length === 0) {
      throw new DatasetFormatError("Dataset must contain at least one sample");
    }

    return samples;
  }

  private static parseJsonlSamples(data: unknown): GoldenDatasetSample[] {
    const text =
      typeof data === "string"
        ? data
        : Array.isArray(data)
          ? null
          : null;
    if (text === null) {
      throw new DatasetFormatError("JSONL data must be a string");
    }

    const lines = text.split("\n").filter((line) => line.trim().length > 0);
    const samples: GoldenDatasetSample[] = [];

    for (let i = 0; i < lines.length; i++) {
      let item: Record<string, unknown>;
      try {
        item = JSON.parse(lines[i]) as Record<string, unknown>;
      } catch {
        throw new DatasetFormatError(`JSONL line ${i + 1} is not valid JSON`);
      }
      if (typeof item.input !== "string" || item.input.trim().length === 0) {
        throw new DatasetFormatError(
          `JSONL line ${i + 1} must have a non-empty "input" string`,
        );
      }
      if (
        typeof item.expectedOutput !== "string" ||
        item.expectedOutput.trim().length === 0
      ) {
        throw new DatasetFormatError(
          `JSONL line ${i + 1} must have a non-empty "expectedOutput" string`,
        );
      }
      const sample: GoldenDatasetSample = {
        input: item.input,
        expectedOutput: item.expectedOutput,
      };
      GoldenDatasetService.parseOptionalSampleFields(item, i, sample);
      samples.push(sample);
    }

    if (samples.length === 0) {
      throw new DatasetFormatError("Dataset must contain at least one sample");
    }

    return samples;
  }

  private static parseCsvSamples(data: unknown): GoldenDatasetSample[] {
    if (typeof data !== "string") {
      throw new DatasetFormatError("CSV data must be a string");
    }

    const lines = data.split("\n").filter((line) => line.trim().length > 0);
    if (lines.length < 2) {
      throw new DatasetFormatError(
        "CSV must have a header row and at least one data row",
      );
    }

    const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const inputIdx = header.indexOf("input");
    const outputIdx = header.indexOf("expectedoutput");

    if (inputIdx === -1 || outputIdx === -1) {
      throw new DatasetFormatError(
        'CSV header must contain "input" and "expectedOutput" columns',
      );
    }

    const criteriaIdx = header.indexOf("evaluationcriteria");

    const samples: GoldenDatasetSample[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = GoldenDatasetService.parseCsvLine(lines[i]);
      const input = cols[inputIdx]?.trim() ?? "";
      const expectedOutput = cols[outputIdx]?.trim() ?? "";

      if (!input || !expectedOutput) {
        throw new DatasetFormatError(
          `Row ${i + 1}: "input" and "expectedOutput" must not be empty`,
        );
      }

      const sample: GoldenDatasetSample = { input, expectedOutput };
      if (criteriaIdx !== -1 && cols[criteriaIdx]?.trim()) {
        sample.evaluationCriteria = cols[criteriaIdx]
          .split(";")
          .map((c) => c.trim())
          .filter(Boolean);
      }

      samples.push(sample);
    }

    if (samples.length === 0) {
      throw new DatasetFormatError("Dataset must contain at least one sample");
    }

    return samples;
  }

  private static parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        result.push(current);
        current = "";
      } else {
        current += char;
      }
    }
    result.push(current);
    return result;
  }

  // ── Private helpers ───────────────────────────────────────────────

  private computeMetadata(
    samples: GoldenDatasetSample[],
  ): GoldenDatasetVersionDocument["metadata"] {
    const sampleCount = samples.length;
    const totalInputLen = samples.reduce((s, r) => s + r.input.length, 0);
    const totalOutputLen = samples.reduce(
      (s, r) => s + r.expectedOutput.length,
      0,
    );

    return {
      sampleCount,
      avgInputLength: sampleCount > 0 ? Math.round(totalInputLen / sampleCount) : 0,
      avgOutputLength: sampleCount > 0 ? Math.round(totalOutputLen / sampleCount) : 0,
    };
  }

  private estimateStorageMb(samples: GoldenDatasetSample[]): number {
    const bytes = samples.reduce((total, s) => {
      let size = s.input.length + s.expectedOutput.length;
      if (s.evaluationCriteria) {
        size += s.evaluationCriteria.join("").length;
      }
      if (s.context) {
        size += s.context.join("").length;
      }
      if (s.sourceFile) {
        size += s.sourceFile.length;
      }
      return total + size;
    }, 0);

    // Add ~30% overhead for MongoDB BSON encoding + document structure
    return parseFloat(((bytes * 1.3) / (1024 * 1024)).toFixed(3));
  }

  /**
   * Free tier: dataset limit 0 for uploads, plus TIER_SAMPLE_DATASET_CARVEOUT
   * sample imports. Paid tiers: total datasets (including samples) capped by plan.
   */
  private async checkDatasetLimitForCreate(isSample: boolean): Promise<void> {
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
