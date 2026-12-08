import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { INFERENCE_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/inference-model.schema";
import { InferenceModelRepository } from "../../../model-registry/workflows/catalog/inference-model.repository";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";
import { scoringSubjectFromInferenceDoc } from "./model-scoring.extract";
import { loadScoringEvidence } from "./model-scoring.evidence";
import {
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import {
  clampManualBoost,
  rankTopNForCategory,
  scoreAllCategories,
  validateScoringProfile,
} from "./model-scoring.formula";
import {
  DEFAULT_SCORING_PROFILE,
  MODEL_SCORING_CONFIG_KEY,
  SCORING_LIST_SORT_ORDERS,
  ScoringProfileValidationError,
  scoringCategoryById,
  type ModelScoringProfile,
  type ModelScoringState,
  type ScoredModel,
  type ScoringListSortField,
  type ScoringEvidence,
  type ScoringListSortOrder,
  type ScoringSubject,
} from "./model-scoring.schema";

const BULK_SIZE = 500;
const scoringListCollator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export interface ScoringListFilters {
  search?: string;
  category?: string;
  provider?: string;
  status?: string;
  sort?: ScoringListSortField;
  order?: ScoringListSortOrder;
  limit?: number;
  offset?: number;
}

export interface ScoringListRow {
  inferenceId: string;
  name: string;
  providerSlug: string;
  status: string;
  capabilities: string[];
  costPer1k: number | null;
  contextWindow: number | null;
  releasedAt: string | null;
  computedScore: number;
  finalScore: number;
  manualBoost: number;
  /** Share of quality factors backed by benchmark data (0–1), in the category when one is filtered. */
  coverage: number;
  /** Quick Compare adjustment in score points. */
  evidence: number;
  categoryRank: number | null;
  scoredAt: string | null;
  profileVersion: number | null;
}

function compareScoringListValues(a: string | number | null, b: string | number | null, direction: number): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return (a - b) * direction;
  return scoringListCollator.compare(String(a), String(b)) * direction;
}

export interface PreviewTopNResult {
  category: { id: string; label: string };
  topN: number;
  models: Array<{
    inferenceId: string;
    displayName: string;
    providerSlug: string;
    rank: number;
    computedScore: number;
    finalScore: number;
    manualBoost: number;
    costPer1k: number | null;
    contextWindow: number | null;
    releasedAt: string | null;
    breakdown: ScoredModel["breakdown"];
  }>;
  totalMatching: number;
  warning: string | null;
  profileVersion: number;
}

interface ScoringActor {
  userId: ObjectId;
  headers: Headers;
}

export class ModelScoringService {
  private inferenceRepo: InferenceModelRepository;
  private configService: SystemConfigService;
  private auditRepo: AuditLogRepository;

  constructor(private db: Db) {
    this.inferenceRepo = new InferenceModelRepository(db);
    this.configService = new SystemConfigService(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async getProfile(): Promise<ModelScoringProfile> {
    const raw = await this.configService.getConfig(
      MODEL_SCORING_CONFIG_KEY,
      "global",
    );
    if (!raw || typeof raw !== "object") return { ...DEFAULT_SCORING_PROFILE };
    try {
      return validateScoringProfile(raw as Partial<ModelScoringProfile>);
    } catch {
      return { ...DEFAULT_SCORING_PROFILE };
    }
  }

  async saveProfile(
    input: Partial<ModelScoringProfile>,
    actor: ScoringActor,
  ): Promise<ModelScoringProfile> {
    const current = await this.getProfile();
    const next = validateScoringProfile({
      ...current,
      ...input,
      weights: { ...current.weights, ...(input.weights ?? {}) },
      categoryLeaderboardScoreKeys: {
        ...current.categoryLeaderboardScoreKeys,
        ...(input.categoryLeaderboardScoreKeys ?? {}),
      },
      version: current.version + 1,
    });

    await this.configService.setConfig(
      {
        key: MODEL_SCORING_CONFIG_KEY,
        value: next,
        valueType: "json",
        scope: "global",
        description: "Global model scoring weights and category benchmark map",
      },
      { headers: actor.headers, actorId: actor.userId },
    );

    return next;
  }

  async recomputeAll(actor?: ScoringActor): Promise<{
    updated: number;
    durationMs: number;
    profileVersion: number;
  }> {
    const started = Date.now();
    const profile = await this.getProfile();
    const { subjects, evidence } = await this.loadInputs();
    const scored = scoreAllCategories(subjects, profile, new Date(), evidence);
    const scoredAt = new Date();

    const ops = scored.map((row) => ({
      updateOne: {
        filter: { _id: new ObjectId(row.subject.mongoId) },
        update: {
          $set: {
            scoring: toPersistedState(row, profile.version, scoredAt),
            updatedAt: scoredAt,
          },
        },
      },
    }));

    const col = this.db.collection(INFERENCE_MODELS_COLLECTION);
    let updated = 0;
    for (let i = 0; i < ops.length; i += BULK_SIZE) {
      const chunk = ops.slice(i, i + BULK_SIZE);
      if (chunk.length === 0) continue;
      const result = await col.bulkWrite(chunk, { ordered: false });
      updated += result.modifiedCount + result.upsertedCount;
    }

    if (actor) {
      await this.auditRepo.log(
        createAuditEntry({
          organizationId: null,
          actor: { userId: actor.userId, type: "user" },
          action: "model.score_recompute",
          resourceType: "inferenceModels",
          resourceId: MODEL_SCORING_CONFIG_KEY,
          after: { updated, profileVersion: profile.version },
          headers: actor.headers,
        }),
      );
    }

    return {
      updated,
      durationMs: Date.now() - started,
      profileVersion: profile.version,
    };
  }

  async listModels(filters: ScoringListFilters = {}): Promise<{
    models: ScoringListRow[];
    total: number;
    /** Matching models with any benchmark data. */
    measured: number;
  }> {
    const profile = await this.getProfile();
    const { subjects, evidence } = await this.loadInputs();
    let scored = scoreAllCategories(subjects, profile, new Date(), evidence);

    const q = filters.search?.trim().toLowerCase();
    if (q) {
      scored = scored.filter(
        (row) =>
          row.subject.name.toLowerCase().includes(q) ||
          row.subject.inferenceId.toLowerCase().includes(q) ||
          row.subject.providerSlug.toLowerCase().includes(q),
      );
    }
    if (filters.provider) {
      const slug = filters.provider.toLowerCase();
      scored = scored.filter((row) => row.subject.providerSlug === slug);
    }
    if (filters.status) {
      const status = filters.status.toLowerCase();
      scored = scored.filter(
        (row) => row.subject.status.toLowerCase() === status,
      );
    }
    const category = filters.category ? scoringCategoryById(filters.category) : undefined;
    if (category) scored = scored.filter((row) => row.categoryRanks[category.id] != null);

    const models: ScoringListRow[] = scored.map((row) => {
      const breakdown =
        (category && row.categoryRanks[category.id]?.breakdown) ||
        row.breakdown;
      return {
        inferenceId: row.subject.inferenceId,
        name: row.subject.name,
        providerSlug: row.subject.providerSlug,
        status: row.subject.status,
        capabilities: row.subject.capabilities,
        costPer1k: row.subject.costPer1k,
        contextWindow: row.subject.contextWindow,
        releasedAt: row.subject.releasedAt?.toISOString() ?? null,
        computedScore: row.computedScore,
        finalScore: row.finalScore,
        manualBoost: row.subject.manualBoost,
        coverage: breakdown.coverage ?? 0,
        evidence: breakdown.evidence ?? 0,
        categoryRank: category ? (row.categoryRanks[category.id]?.rank ?? null) : null,
        scoredAt: null,
        profileVersion: profile.version,
      };
    });
    const defaultSort = category ? "categoryRank" : "finalScore";
    const defaultDirection = category ? 1 : -1;
    const sort = filters.sort === "categoryRank" && !category ? undefined : filters.sort;
    const field = sort ?? defaultSort;
    const order = (sort ? filters.order : undefined) ?? SCORING_LIST_SORT_ORDERS[field];
    const direction = order === "asc" ? 1 : -1;
    models.sort((a, b) =>
      compareScoringListValues(a[field], b[field], direction) ||
      compareScoringListValues(a[defaultSort], b[defaultSort], defaultDirection) ||
      a.inferenceId.localeCompare(b.inferenceId),
    );

    const offset = Math.max(0, filters.offset ?? 0);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 25));
    return {
      total: models.length,
      measured: models.filter((m) => m.coverage > 0).length,
      models: models.slice(offset, offset + limit),
    };
  }

  async setManualBoost(
    inferenceId: string,
    manualBoost: number,
    actor: ScoringActor,
  ): Promise<ScoringListRow> {
    const boost = clampManualBoost(manualBoost);
    const doc = await this.inferenceRepo.findOneByOpenRouterId(inferenceId);
    if (!doc) {
      throw new ScoringProfileValidationError(
        `Inference model "${inferenceId}" not found`,
      );
    }

    const beforeBoost = scoringSubjectFromInferenceDoc(doc)?.manualBoost ?? 0;
    await this.inferenceRepo.updateInferenceModelById(doc._id, {
      "scoring.manualBoost": boost,
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: actor.userId, type: "user" },
        action: "model.score_boost",
        resourceType: "inferenceModels",
        resourceId: inferenceId,
        before: { manualBoost: beforeBoost },
        after: { manualBoost: boost },
        headers: actor.headers,
      }),
    );

    await this.recomputeAll();

    const listed = await this.listModels({ search: inferenceId, limit: 20 });
    const row =
      listed.models.find((m) => m.inferenceId === inferenceId) ??
      listed.models[0];
    if (!row) {
      throw new ScoringProfileValidationError(
        `Inference model "${inferenceId}" not found after recompute`,
      );
    }
    return row;
  }

  async previewTopN(options: {
    categoryId: string;
    providerSlugs?: string[];
    topN?: number;
  }): Promise<PreviewTopNResult> {
    const category = scoringCategoryById(options.categoryId);
    if (!category) {
      throw new ScoringProfileValidationError(
        `Unknown category "${options.categoryId}"`,
      );
    }

    const profile = await this.getProfile();
    const { subjects, evidence } = await this.loadInputs();
    const { models, totalMatching } = rankTopNForCategory(
      subjects,
      category.id,
      profile,
      {
        providerSlugs: options.providerSlugs,
        topN: options.topN ?? profile.topN,
        evidence,
      },
    );

    const topN = options.topN ?? profile.topN;
    let warning: string | null = null;
    if (totalMatching === 0) {
      warning = "No active models match this category and provider filter.";
    } else if (totalMatching < topN) {
      warning = `Only ${totalMatching} model${totalMatching === 1 ? "" : "s"} match; running with fewer than ${topN}.`;
    }

    return {
      category: { id: category.id, label: category.label },
      topN,
      totalMatching,
      warning,
      profileVersion: profile.version,
      models: models.map((row, idx) => ({
        inferenceId: row.subject.inferenceId,
        displayName: row.subject.name,
        providerSlug: row.subject.providerSlug,
        rank: idx + 1,
        computedScore: row.computedScore,
        finalScore: row.finalScore,
        manualBoost: row.subject.manualBoost,
        costPer1k: row.subject.costPer1k,
        contextWindow: row.subject.contextWindow,
        releasedAt: row.subject.releasedAt?.toISOString() ?? null,
        breakdown: row.breakdown,
      })),
    };
  }

  /**
   * Snapshot explicitly chosen inference models, in request order.
   * Scores come from the category when the model is ranked there.
   */
  async resolveSelectedModels(options: {
    categoryId: string;
    inferenceIds: string[];
    maxModels: number;
  }): Promise<PreviewTopNResult["models"]> {
    const category = scoringCategoryById(options.categoryId);
    if (!category) {
      throw new ScoringProfileValidationError(
        `Unknown category "${options.categoryId}"`,
      );
    }

    const unique: string[] = [];
    const seen = new Set<string>();
    for (const raw of options.inferenceIds) {
      const id = raw.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      unique.push(id);
    }
    if (unique.length === 0) {
      throw new ScoringProfileValidationError("Select at least one model.");
    }
    if (unique.length > options.maxModels) {
      throw new ScoringProfileValidationError(
        `Select at most ${options.maxModels} models.`,
      );
    }

    const profile = await this.getProfile();
    const { subjects, evidence } = await this.loadInputs();
    const bySubject = new Map(subjects.map((subject) => [subject.inferenceId, subject]));
    const scored = scoreAllCategories(subjects, profile, new Date(), evidence);
    const byScore = new Map(scored.map((row) => [row.subject.inferenceId, row]));

    const missing: string[] = [];
    const models: PreviewTopNResult["models"] = [];
    unique.forEach((inferenceId, index) => {
      const subject = bySubject.get(inferenceId);
      const status = subject?.status.toLowerCase();
      if (!subject || status === "deprecated" || status === "inactive") {
        missing.push(inferenceId);
        return;
      }
      const row = byScore.get(inferenceId);
      const cat = row?.categoryRanks[category.id];
      models.push({
        inferenceId,
        displayName: subject.name,
        providerSlug: subject.providerSlug,
        rank: index + 1,
        computedScore: cat?.computed ?? row?.computedScore ?? 0,
        finalScore: cat?.final ?? row?.finalScore ?? 0,
        manualBoost: subject.manualBoost,
        costPer1k: subject.costPer1k,
        contextWindow: subject.contextWindow,
        releasedAt: subject.releasedAt?.toISOString() ?? null,
        breakdown: cat?.breakdown ??
          row?.breakdown ?? {
            bench: 0,
            cost: 0,
            context: 0,
            perf: 0,
            recency: 0,
            coverage: 0,
            evidence: 0,
          },
      });
    });

    if (missing.length > 0) {
      throw new ScoringProfileValidationError(
        `Unknown or inactive inference model: ${missing.join(", ")}`,
      );
    }
    return models;
  }

  private async loadInputs(): Promise<{
    subjects: ScoringSubject[];
    evidence: ScoringEvidence;
  }> {
    const [subjects, evidence] = await Promise.all([
      this.loadSubjects(),
      loadScoringEvidence(this.db),
    ]);
    return { subjects, evidence };
  }

  private async loadSubjects(): Promise<ScoringSubject[]> {
    const docs = await this.inferenceRepo.loadAllInferenceModels();
    const stagedIds = docs
      .map((doc) => (doc as Record<string, unknown>).stagedModelId)
      .filter(
        (id): id is string | ObjectId =>
          typeof id === "string" || id instanceof ObjectId,
      )
      .map((id) => String(id))
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    const staged = stagedIds.length
      ? await this.db
          .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
          .find(
            { _id: { $in: stagedIds } },
            {
              projection: {
                leaderboardScores: 1,
                "artificialAnalysis.leaderboardScores": 1,
              },
            },
          )
          .toArray()
      : [];
    const stagedById = new Map(staged.map((m) => [m._id.toString(), m]));

    const subjects: ScoringSubject[] = [];
    for (const doc of docs) {
      const stagedId = (doc as Record<string, unknown>).stagedModelId;
      const catalog =
        stagedId != null ? stagedById.get(String(stagedId)) : undefined;
      const subject = scoringSubjectFromInferenceDoc(doc, catalog);
      if (subject) subjects.push(subject);
    }
    return subjects;
  }
}

function toPersistedState(
  row: ScoredModel,
  profileVersion: number,
  scoredAt: Date,
): ModelScoringState {
  return {
    computedScore: row.computedScore,
    finalScore: row.finalScore,
    manualBoost: clampManualBoost(row.subject.manualBoost),
    categoryRanks: row.categoryRanks,
    breakdown: row.breakdown,
    scoredAt,
    profileVersion,
  };
}
