import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../../../../test/helpers/mongodb";
import { requireSuperadmin } from "../../../../middleware/rbac";
import { AUDIT_LOGS_COLLECTION } from "../../../../modules/audit/audit.schema";
import { resolveOpenRouterApiKey } from "../job-management/openrouter-client";
import { decryptSecret } from "./credentials-crypto";
import { PROVIDER_CONNECTIONS_COLLECTION, ProviderConnectionRevisionConflictError } from "./provider-connection.schema";
import { ProviderConnectionService } from "./provider-connection.service";
import { ProviderSourceImportService } from "./provider-source-import.service";
import {
  resolveInferenceCredentials,
  toInferenceCredentialWire,
} from "./resolve-credentials";

let db: Db;
const originalKey = process.env.PROVIDER_CREDENTIALS_KEY;
const originalOpenRouter = process.env.OPENROUTER_API_KEY;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  process.env.PROVIDER_CREDENTIALS_KEY = randomBytes(32).toString("base64");
  delete process.env.OPENROUTER_API_KEY;
  await db.collection(PROVIDER_CONNECTIONS_COLLECTION).createIndex({ slug: 1 }, { unique: true });
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.PROVIDER_CREDENTIALS_KEY;
  else process.env.PROVIDER_CREDENTIALS_KEY = originalKey;
  if (originalOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalOpenRouter;
});

describe("provider connections", () => {
  it("activates a tested source only at its expected revision and preserves its credentials", async () => {
    const service = new ProviderConnectionService(db);
    const created = await service.create({
      name: "OpenAI",
      slug: "openai",
      adapter: "openai-compatible",
      catalogProviderSlug: "openai",
      apiBaseUrl: "https://api.openai.com/v1",
      apiKey: "test-key",
      status: "inactive",
    }, ctx);
    const before = await db.collection(PROVIDER_CONNECTIONS_COLLECTION).findOne({ slug: created.slug });
    const staleRevision = new Date(new Date(created.updatedAt).getTime() - 1);

    await expect(service.update(created.id, { status: "active" }, ctx, {
      expectedUpdatedAt: staleRevision, preserveCredentials: true,
    })).rejects.toBeInstanceOf(ProviderConnectionRevisionConflictError);
    expect((await service.get(created.id)).status).toBe("inactive");

    const activated = await service.update(created.id, { status: "active" }, ctx, {
      expectedUpdatedAt: new Date(created.updatedAt), preserveCredentials: true,
    });
    const after = await db.collection(PROVIDER_CONNECTIONS_COLLECTION).findOne({ slug: created.slug });
    expect(activated.status).toBe("active");
    expect(after?.credentials).toEqual(before?.credentials);
  });

  it("stores secrets encrypted and keeps them out of API and audit payloads", async () => {
    const service = new ProviderConnectionService(db);
    const view = await service.create(
      {
        name: "OpenAI",
        slug: "openai",
        adapter: "openai-compatible",
        catalogProviderSlug: "openai",
        apiBaseUrl: "https://api.openai.com/v1",
        apiKey: "sk-super-secret",
        secretKey: "sec-hidden",
      },
      ctx,
    );

    expect(view.apiKeyConfigured).toBe(true);
    expect(view.secretKeyConfigured).toBe(true);
    expect(JSON.stringify(view)).not.toContain("sk-super-secret");
    expect(JSON.stringify(view)).not.toContain("sec-hidden");

    const stored = await db.collection(PROVIDER_CONNECTIONS_COLLECTION).findOne({ slug: "openai" });
    const encrypted = stored?.credentials?.apiKey;
    expect(encrypted?.ciphertext).toBeTruthy();
    expect(encrypted.ciphertext).not.toContain("sk-super-secret");
    expect(decryptSecret(encrypted)).toBe("sk-super-secret");

    const audits = await db.collection(AUDIT_LOGS_COLLECTION).find({}).toArray();
    const serialized = JSON.stringify(audits);
    expect(serialized).not.toContain("sk-super-secret");
    expect(serialized).not.toContain("sec-hidden");
    expect(serialized).toContain("provider_connection.create");
  });

  it("imports valid rows and reports invalid rows without dropping the rest", async () => {
    const service = new ProviderConnectionService(db);
    const result = await service.importConnections(
      {
        providers: [
          { name: "Broken", slug: "NOT VALID", adapter: "openai-compatible" },
          {
            name: "OpenAI",
            slug: "openai",
            adapter: "openai-compatible",
            catalogProviderSlug: "openai",
            apiKey: "sk-first",
          },
          {
            name: "OpenAI Updated",
            slug: "openai",
            description: "Direct",
            adapter: "openai-compatible",
            catalogProviderSlug: "openai",
            apiBaseUrl: "https://api.openai.com/v1",
          },
        ],
      },
      ctx,
    );

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.index).toBe(0);
    expect(result.created).toEqual(["openai"]);
    expect(result.updated).toEqual(["openai"]);

    const listed = await service.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.name).toBe("OpenAI Updated");
    expect(listed[0]?.apiKeyConfigured).toBe(true);
    expect(JSON.stringify(listed)).not.toContain("sk-first");
  });

  it("returns the existing forbidden response for a non-superadmin", async () => {
    const response = await requireSuperadmin(db, new ObjectId().toString());
    expect(response).toBeInstanceOf(Response);
    const denied = response as Response;
    expect(denied.status).toBe(403);
    await expect(denied.json()).resolves.toMatchObject({ code: "SUPERADMIN_REQUIRED" });
  });
});

describe("guided provider source import", () => {
  it("validates the downloadable example without writing and creates selected sources inactive", async () => {
    const example = new URL("../../../../../../public/samples/provider-sources-template.json", import.meta.url);
    const template = JSON.parse(await readFile(example, "utf8"));
    template.providers.push({ name: "Another provider", slug: "another", adapter: "openrouter" });
    const service = new ProviderConnectionService(db);
    const importer = new ProviderSourceImportService(db);

    const preview = await importer.preview(template);
    expect(preview.errors).toEqual([]);
    expect(preview.rows.map(({ action, changes }) => ({ action, status: changes.find(({ field }) => field === "status")?.after }))).toEqual([
      { action: "create", status: "inactive" },
      { action: "create", status: "inactive" },
    ]);
    expect(await service.list()).toEqual([]);

    const [selected] = preview.rows;
    await expect(importer.apply(template, [{ index: selected!.index, fingerprint: selected!.fingerprint }], ctx)).resolves.toEqual({
      created: ["openrouter-example"], updated: [], errors: [],
    });
    expect(await service.list()).toMatchObject([{ slug: "openrouter-example", status: "inactive", apiKeyConfigured: false }]);
  });

  it("previews explicit changes and preserves omitted settings and credentials", async () => {
    const service = new ProviderConnectionService(db);
    const importer = new ProviderSourceImportService(db);
    const existing = await service.create({
      name: "OpenAI",
      slug: "openai",
      adapter: "openai-compatible",
      apiBaseUrl: "https://api.openai.com/v1",
      catalogProviderSlug: "openai",
      docsUrl: "https://api.openai.com/docs",
      apiKey: "stored-secret",
    }, ctx);
    const collection = db.collection(PROVIDER_CONNECTIONS_COLLECTION);
    const before = (await collection.findOne({ slug: "openai" }))?.credentials;
    const input = {
      providers: [
        { slug: "openai", name: "OpenAI updated", adapter: "openai-compatible", docsUrl: null },
        { slug: "openrouter", name: "OpenRouter", adapter: "openrouter" },
      ],
    };
    const preview = await importer.preview(input);
    const [update, create] = preview.rows;
    expect(update).toMatchObject({
      action: "update",
      changes: [
        { field: "name", before: "OpenAI", after: "OpenAI updated" },
        { field: "docsUrl", before: "https://api.openai.com/docs", after: null },
      ],
    });
    expect(JSON.stringify(preview)).not.toContain("stored-secret");

    await expect(importer.apply(input, [{ index: create!.index, fingerprint: create!.fingerprint }], ctx)).resolves.toMatchObject({ created: ["openrouter"], updated: [] });
    expect(await service.get(existing.id)).toMatchObject({ name: "OpenAI" });

    await expect(importer.apply(input, [{ index: update!.index, fingerprint: update!.fingerprint }], ctx)).resolves.toMatchObject({ updated: ["openai"], errors: [] });
    expect(await service.get(existing.id)).toMatchObject({
      name: "OpenAI updated",
      catalogProviderSlug: "openai",
      status: "active",
      apiBaseUrl: "https://api.openai.com/v1",
      docsUrl: null,
      apiKeyConfigured: true,
    });
    expect((await collection.findOne({ slug: "openai" }))?.credentials).toEqual(before);
  });

  it("rejects ambiguous rows, activation, credential fields, and changes to live endpoints", async () => {
    const service = new ProviderConnectionService(db);
    const importer = new ProviderSourceImportService(db);
    const source = { name: "Example", adapter: "openrouter" };
    await service.create({ ...source, slug: "live", adapter: "openrouter", status: "active" }, ctx);
    await service.create({ ...source, slug: "inactive", adapter: "openrouter", status: "inactive" }, ctx);

    const preview = await importer.preview({ providers: [
      { ...source, slug: "duplicate" },
      { ...source, slug: "duplicate" },
      { ...source, slug: "new-active", status: "active" },
      { ...source, slug: "inactive", status: "active" },
      { ...source, slug: "leak", apiKey: "secret-example" },
      { ...source, slug: "url", apiBaseUrl: "https://example.com?token=secret-example" },
      { ...source, slug: "live", apiBaseUrl: "https://example.com" },
      { ...source, slug: "direct", adapter: "openai-compatible" },
    ] });
    expect(preview.rows).toEqual([]);
    expect(preview.errors.map(({ message }) => message)).toEqual([
      expect.stringContaining("more than once"),
      expect.stringContaining("more than once"),
      expect.stringContaining("as inactive"),
      expect.stringContaining("as inactive"),
      expect.stringContaining("Remove credentials"),
      expect.stringContaining("embedded credentials"),
      expect.stringContaining("Deactivate this source"),
      expect.stringContaining("catalogProviderSlug"),
    ]);
    expect(JSON.stringify(preview)).not.toContain("secret-example");
  });

  it("applies at most one concurrent update based on the same source revision", async () => {
    const service = new ProviderConnectionService(db);
    const importer = new ProviderSourceImportService(db);
    const source = { name: "OpenRouter", slug: "openrouter", adapter: "openrouter" as const };
    const existing = await service.create(source, ctx);
    const files = ["First", "Second"].map((description) => ({ providers: [{ ...source, description }] }));
    const previews = await Promise.all(files.map((file) => importer.preview(file)));

    const results = await Promise.all(files.map((file, index) => {
      const row = previews[index]!.rows[0]!;
      return importer.apply(file, [{ index: row.index, fingerprint: row.fingerprint }], ctx);
    }));
    expect(results.flatMap(({ updated }) => updated)).toEqual(["openrouter"]);
    expect(results.flatMap(({ errors }) => errors)).toMatchObject([{ index: 0, message: expect.stringContaining("since preview") }]);
    expect(["First", "Second"]).toContain((await service.get(existing.id)).description);
  });
});

describe("inference credential resolution", () => {
  it("uses a direct provider key and falls back to OpenRouter env when none exists", async () => {
    process.env.OPENROUTER_API_KEY = "sk-env-openrouter";
    const service = new ProviderConnectionService(db);
    await service.create(
      {
        name: "OpenAI",
        slug: "openai",
        adapter: "openai-compatible",
        catalogProviderSlug: "openai",
        apiBaseUrl: "https://api.openai.com/v1",
        apiKey: "sk-openai-db",
      },
      ctx,
    );

    const direct = await resolveInferenceCredentials(db, "openai");
    expect(toInferenceCredentialWire(direct)).toEqual({
      api_base_url: "https://api.openai.com/v1",
      api_key: "sk-openai-db",
      adapter: "openai-compatible",
    });

    const aggregate = await resolveInferenceCredentials(db, "anthropic");
    expect(aggregate?.source).toBe("environment");
    expect(aggregate?.apiKey).toBe("sk-env-openrouter");
    expect(aggregate?.adapter).toBe("openrouter");
  });

  it("prefers a stored OpenRouter key over the environment", async () => {
    process.env.OPENROUTER_API_KEY = "sk-env-openrouter";
    const service = new ProviderConnectionService(db);
    await service.create(
      {
        name: "OpenRouter",
        slug: "openrouter",
        adapter: "openrouter",
        apiBaseUrl: "https://openrouter.ai/api/v1",
        apiKey: "sk-db-openrouter",
      },
      ctx,
    );

    const resolved = await resolveInferenceCredentials(db, "anthropic");
    expect(resolved?.apiKey).toBe("sk-db-openrouter");
    expect(resolved?.source).toBe("database");
    expect(resolveOpenRouterApiKey("sk-db-openrouter")).toBe("sk-db-openrouter");
    expect(resolveOpenRouterApiKey(undefined)).toBe("sk-env-openrouter");
    expect(resolveOpenRouterApiKey("")).toBe("sk-env-openrouter");
  });
});
