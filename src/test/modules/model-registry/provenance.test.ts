import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { requireSuperadminOrNotFound } from "../../../lib/middleware/rbac.js";
import { emptyRegistryRefreshStats } from "../../../lib/features/model-ingestion/workflows/job-management/registry-refresh.schema.js";
import { ProvenanceService } from "../../../lib/features/model-registry/workflows/catalog/provenance.service.js";
import {
  FRESHNESS_MS,
  buildProvenanceFields,
  classifyPrimarySource,
  freshnessBucket,
  parseProvenanceListQuery,
  summarizeModelProvenance,
} from "../../../lib/features/model-registry/workflows/catalog/provenance.js";

describe("provenance classification", () => {
  const now = new Date("2026-10-15T12:00:00.000Z");

  it("labels an OpenRouter row that still keeps a direct alias", () => {
    const summary = summarizeModelProvenance({
      primarySource: "openrouter",
      identifier: "claude-sonnet-4.5",
      modelSlug: "claude-sonnet-4.5",
      openRouter: {
        canonicalSlug: "anthropic/claude-sonnet-4.5",
        endpoints: [{ providerName: "Anthropic" }],
        endpointsFetchedAt: "2026-10-15T11:00:00.000Z",
      },
      sourceAliases: {
        direct: {
          connectionSlug: "anthropic-direct",
          nativeId: "claude-sonnet-4-5-20250929",
          fetchedAt: "2026-10-14T00:00:00.000Z",
        },
      },
      artificialAnalysis: {
        modelSlug: "claude-sonnet-4-5",
        modelDetailSourceUrl: "https://artificialanalysis.ai/models/claude-sonnet",
        modelDetailCrawledAt: "2026-10-13T00:00:00.000Z",
      },
      lastRefresh: { at: "2026-10-15T11:30:00.000Z", outcome: "updated" },
      promoted: true,
    });

    expect(summary.primarySource).toBe("openrouter");
    expect(summary.directAlias?.nativeId).toBe("claude-sonnet-4-5-20250929");
    expect(summary.hasArtificialAnalysis).toBe(true);
    expect(summary.fields.map((field) => [field.group, field.source, field.evidence])).toEqual([
      [
        "Canonical identity, context, and list pricing",
        "OpenRouter",
        "anthropic/claude-sonnet-4.5",
      ],
      ["Native host id", "anthropic-direct", "claude-sonnet-4-5-20250929"],
      [
        "Leaderboard scores, speed, and pricing summary",
        "Artificial Analysis",
        "claude-sonnet-4-5 · https://artificialanalysis.ai/models/claude-sonnet",
      ],
      ["Endpoint and hosting quotes", "OpenRouter", "1 endpoint"],
      ["Live inference copy", "Inference catalog", "Promoted"],
    ]);
  });

  it("attributes a direct-only row to the host connection", () => {
    const fields = buildProvenanceFields({
      primarySource: "direct",
      identifier: "claude-opus-4-7",
      sourceAliases: {
        direct: {
          connectionSlug: "anthropic-direct",
          nativeId: "claude-opus-4-7-20260101",
          fetchedAt: now,
        },
      },
      promoted: false,
    });

    expect(fields[0]).toMatchObject({
      source: "anthropic-direct",
      evidence: "claude-opus-4-7",
    });
    expect(fields.some((field) => field.source === "Artificial Analysis")).toBe(false);
    expect(fields.at(-1)).toMatchObject({ source: "Not promoted", evidence: "No inference row" });
  });

  it("keeps a legacy row visible as unrecorded", () => {
    expect(classifyPrimarySource({})).toBe("unrecorded");
    expect(classifyPrimarySource({ primarySource: "legacy" })).toBe("unrecorded");
    const fields = buildProvenanceFields({ identifier: "old-model" });
    expect(fields[0]).toMatchObject({ source: "Unrecorded", evidence: "old-model" });
  });

  it("still credits OpenRouter when an unrecorded row already has that block", () => {
    const fields = buildProvenanceFields({
      identifier: "gpt-4o",
      openRouter: { canonicalSlug: "openai/gpt-4o" },
    });
    expect(classifyPrimarySource({ openRouter: { canonicalSlug: "openai/gpt-4o" } })).toBe(
      "unrecorded",
    );
    expect(fields[0]?.source).toBe("OpenRouter");
  });

  it("buckets freshness on fixed windows", () => {
    expect(freshnessBucket(null, now)).toBe("never");
    expect(freshnessBucket(new Date(now.getTime() + 5_000), now)).toBe("24h");
    expect(freshnessBucket(new Date(now.getTime() - FRESHNESS_MS.h24), now)).toBe("24h");
    expect(freshnessBucket(new Date(now.getTime() - FRESHNESS_MS.h24 - 1), now)).toBe("7d");
    expect(freshnessBucket(new Date(now.getTime() - FRESHNESS_MS.d7 - 1), now)).toBe("30d");
    expect(freshnessBucket(new Date(now.getTime() - FRESHNESS_MS.d30 - 1), now)).toBe("older");
  });

  it("drops unknown filters and caps the page size", () => {
    const query = parseProvenanceListQuery(
      new URLSearchParams({
        search: "  claude  ",
        primarySource: "nope",
        dataQuality: "complete",
        refreshOutcome: "updated",
        limit: "500",
        offset: "-4",
      }),
    );
    expect(query).toEqual({
      search: "claude",
      dataQuality: "complete",
      refreshOutcome: "updated",
      limit: 100,
      offset: 0,
    });
  });
});

describe("provenance service", () => {
  let db: Db;

  beforeAll(async () => {
    await setupTestDb();
    db = getTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  async function seedCatalog() {
    const providerId = new ObjectId();
    const sonnetId = new ObjectId();
    const opusId = new ObjectId();
    const legacyId = new ObjectId();
    const jobId = new ObjectId();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);

    await db.collection("providers").insertOne({
      _id: providerId,
      name: "Anthropic",
      slug: "anthropic",
      regions: [],
      dataProcessingLocations: [],
      complianceCertifications: [],
      status: "active",
      createdAt: hourAgo,
      updatedAt: hourAgo,
    });

    await db.collection("providerConnections").insertMany([
      {
        _id: new ObjectId(),
        name: "OpenRouter",
        slug: "openrouter",
        description: "",
        adapter: "openrouter",
        status: "active",
        credentials: {
          apiKey: { ciphertext: "SECRET-CIPHERTEXT", iv: "iv", tag: "tag" },
        },
        lastRefreshJobId: jobId,
        lastRefreshAt: hourAgo,
        createdAt: hourAgo,
        updatedAt: hourAgo,
      },
      {
        _id: new ObjectId(),
        name: "Anthropic direct",
        slug: "anthropic-direct",
        description: "",
        adapter: "anthropic",
        status: "active",
        credentials: {},
        createdAt: hourAgo,
        updatedAt: hourAgo,
      },
      {
        _id: new ObjectId(),
        name: "Artificial Analysis",
        slug: "artificial-analysis",
        description: "",
        adapter: "artificial-analysis",
        status: "active",
        credentials: {},
        createdAt: hourAgo,
        updatedAt: hourAgo,
      },
    ]);

    await db.collection("registryRefreshJobs").insertOne({
      _id: jobId,
      status: "completed",
      trigger: "manual",
      sources: ["openrouter"],
      progress: 100,
      stats: { ...emptyRegistryRefreshStats(), modelsUpdated: 4, errors: ["timeout"] },
      createdBy: new ObjectId(),
      createdAt: hourAgo,
    });

    await db.collection("stagedModels").insertMany([
      {
        _id: sonnetId,
        providerId,
        identifier: "claude-sonnet-4.5",
        modelSlug: "claude-sonnet-4.5",
        displayName: "Claude Sonnet",
        primarySource: "openrouter",
        dataQuality: "complete",
        openRouter: {
          canonicalSlug: "anthropic/claude-sonnet-4.5",
          endpoints: [{ providerName: "Anthropic" }, { providerName: "Together" }],
          endpointsFetchedAt: hourAgo,
        },
        sourceAliases: {
          direct: {
            connectionSlug: "anthropic-direct",
            nativeId: "claude-sonnet-4-5-20250929",
            fetchedAt: hourAgo,
          },
        },
        artificialAnalysis: {
          modelSlug: "claude-sonnet-4-5",
          modelDetailSourceUrl: "https://artificialanalysis.ai/models/claude-sonnet",
          modelDetailCrawledAt: hourAgo,
        },
        lastRefresh: { jobId, at: hourAgo, outcome: "updated" },
        updatedAt: hourAgo,
        createdAt: hourAgo,
      },
      {
        _id: opusId,
        providerId,
        identifier: "claude-opus-4-7",
        displayName: "Claude Opus",
        primarySource: "direct",
        dataQuality: "partial",
        sourceAliases: {
          direct: {
            connectionSlug: "anthropic-direct",
            nativeId: "claude-opus-4-7-20260101",
            fetchedAt: eightDaysAgo,
          },
        },
        lastRefresh: { jobId, at: eightDaysAgo, outcome: "created" },
        updatedAt: eightDaysAgo,
        createdAt: eightDaysAgo,
      },
      {
        _id: legacyId,
        providerId,
        identifier: "legacy-draft",
        displayName: "Legacy draft",
        dataQuality: "unverified",
        updatedAt: eightDaysAgo,
        createdAt: eightDaysAgo,
      },
    ]);

    await db.collection("inferenceModels").insertOne({
      _id: new ObjectId(),
      id: "anthropic/claude-sonnet-4.5",
      stagedModelId: sonnetId.toString(),
    });

    return { sonnetId, opusId, legacyId };
  }

  it("rolls up sources, freshness, and promotion without exposing secrets", async () => {
    await seedCatalog();
    const page = await new ProvenanceService(db).getPage({ limit: 20, offset: 0 });

    expect(page.overview.totals).toEqual({
      staged: 3,
      openrouter: 1,
      direct: 1,
      unrecorded: 1,
      withArtificialAnalysis: 1,
      withDirectAlias: 2,
      promoted: 1,
    });
    expect(page.overview.charts.freshness.map((bar) => [bar.key, bar.count])).toEqual([
      ["24h", 1],
      ["7d", 0],
      ["30d", 1],
      ["older", 0],
      ["never", 1],
    ]);
    expect(page.overview.charts.refreshOutcome.find((bar) => bar.key === "updated")?.count).toBe(1);
    expect(page.overview.charts.refreshOutcome.find((bar) => bar.key === "never")?.count).toBe(1);

    const openRouter = page.sources.find((source) => source.slug === "openrouter");
    const direct = page.sources.find((source) => source.slug === "anthropic-direct");
    const analysis = page.sources.find((source) => source.slug === "artificial-analysis");
    expect(openRouter).toMatchObject({
      modelsOwned: 1,
      modelsAliased: 0,
      artificialAnalysisMatches: null,
      credentialSource: "database",
      lastJob: { status: "completed", modelsUpdated: 4, errorCount: 1 },
    });
    expect(direct).toMatchObject({ modelsOwned: 1, modelsAliased: 1, artificialAnalysisMatches: null });
    expect(analysis).toMatchObject({
      modelsOwned: 0,
      modelsAliased: 0,
      artificialAnalysisMatches: 1,
    });
    expect(JSON.stringify(page.sources)).not.toContain("SECRET-CIPHERTEXT");

    const sonnet = page.models.find((model) => model.identifier === "claude-sonnet-4.5");
    expect(sonnet).toMatchObject({
      primarySource: "openrouter",
      promoted: true,
      hasArtificialAnalysis: true,
      providerName: "Anthropic",
    });
    expect(sonnet?.fields.some((field) => field.evidence === "2 endpoints")).toBe(true);
    expect(sonnet?.directAlias?.nativeId).toBe("claude-sonnet-4-5-20250929");
  });

  it("filters the model table by source, outcome, and native id", async () => {
    await seedCatalog();
    const service = new ProvenanceService(db);

    const direct = await service.getPage({ primarySource: "direct", limit: 20, offset: 0 });
    expect(direct.models.map((model) => model.identifier)).toEqual(["claude-opus-4-7"]);
    expect(direct.total).toBe(1);
    expect(direct.overview.totals.staged).toBe(3);

    const never = await service.getPage({ refreshOutcome: "never", limit: 20, offset: 0 });
    expect(never.models.map((model) => model.displayName)).toEqual(["Legacy draft"]);

    const native = await service.getPage({
      search: "claude-opus-4-7-20260101",
      limit: 20,
      offset: 0,
    });
    expect(native.models.map((model) => model.identifier)).toEqual(["claude-opus-4-7"]);

    const page = await service.getPage({ limit: 1, offset: 0 });
    expect(page.total).toBe(3);
    expect(page.models).toHaveLength(1);
    expect(page.models[0]?.displayName).toBe("Claude Opus");
  });

  it("hides the endpoint from anyone who is not a superadmin", async () => {
    const roleId = new ObjectId();
    const userId = new ObjectId();
    await db.collection("roles").insertMany([
      { _id: roleId, name: "org_admin", scope: "organization" },
      { _id: new ObjectId(), name: "superadmin", scope: "system" },
    ]);
    await db.collection("memberships").insertOne({
      userId,
      organizationId: new ObjectId(),
      roleId,
      createdAt: new Date(),
    });

    const result = await requireSuperadminOrNotFound(db, userId);
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(404);
    await expect((result as Response).json()).resolves.toMatchObject({ code: "NOT_FOUND" });
  });

  it("allows a superadmin membership", async () => {
    const roleId = new ObjectId();
    const userId = new ObjectId();
    await db.collection("roles").insertOne({ _id: roleId, name: "superadmin", scope: "system" });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: null,
      roleId,
      createdAt: new Date(),
    });

    const result = await requireSuperadminOrNotFound(db, userId.toString());
    expect(result).not.toBeInstanceOf(Response);
  });
});
