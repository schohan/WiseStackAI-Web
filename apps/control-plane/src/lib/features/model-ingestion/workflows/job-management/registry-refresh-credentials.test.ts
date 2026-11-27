import { randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { AUDIT_LOGS_COLLECTION } from "../../../../modules/audit/audit.schema";
import { INFERENCE_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/inference-model.schema";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
} from "../../../model-registry/workflows/catalog/model-registry.schema";
import { decryptSecret } from "../source-management/credentials-crypto";
import {
  PROVIDER_CONNECTIONS_COLLECTION,
  type ProviderConnectionDocument,
} from "../source-management/provider-connection.schema";
import { ProviderConnectionService } from "../source-management/provider-connection.service";
import { resolveInferenceCredentials } from "../source-management/resolve-credentials";
import { connectTestConfigDatabase } from "../../../../../test/helpers/test-config";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import { REGISTRY_REFRESH_OUTCOMES_COLLECTION } from "./registry-refresh-outcome.schema";
import {
  REGISTRY_REFRESH_JOBS_COLLECTION,
  type RegistryRefreshSource,
} from "./registry-refresh.schema";
import { executeRegistryRefreshJob } from "./registry-refresh.worker";

const ENV_OPENROUTER_KEY = "sk-env-openrouter-must-not-be-used";
const ENV_AA_KEY = "aa-env-must-not-be-used";
const ENV_OPENROUTER_MODELS = "https://env-catalog.example.test/api/v1/models";
const ENV_AA_MODELS = "https://env-aa.example.test/models";

let db: Db;
let closeDb: () => Promise<void>;
const actorId = new ObjectId();
const ctx = { headers: new Headers(), actorId };

const originalEnv = {
  key: process.env.PROVIDER_CREDENTIALS_KEY,
  openRouter: process.env.OPENROUTER_API_KEY,
  openRouterModels: process.env.OPENROUTER_MODELS_URL,
  artificial: process.env.ARTIFICIAL_ANALYSIS_API_KEY,
  artificialModels: process.env.ARTIFICIAL_ANALYSIS_MODELS_URL,
};

const created = {
  connectionIds: [] as ObjectId[],
  providerSlugs: [] as string[],
  jobIds: [] as ObjectId[],
};

type FetchCall = { url: string; headers: Headers };

function isOpenRouterModelsList(url: string): boolean {
  const parsed = new URL(url);
  return parsed.pathname.endsWith("/models") && parsed.searchParams.get("output_modalities") === "all";
}

beforeAll(async () => {
  const connected = await connectTestConfigDatabase();
  db = connected.db;
  closeDb = connected.close;
  expect(connected.name).toBe("wisestackai-test");
  expect(connected.configPath.endsWith(".env.test") || connected.configPath.endsWith(".env.e2e")).toBe(
    true,
  );
  process.env.PROVIDER_CREDENTIALS_KEY = randomBytes(32).toString("base64");
});

afterAll(async () => {
  restoreEnv("PROVIDER_CREDENTIALS_KEY", originalEnv.key);
  await closeDb?.();
});

beforeEach(() => {
  created.connectionIds = [];
  created.providerSlugs = [];
  created.jobIds = [];
  process.env.OPENROUTER_API_KEY = ENV_OPENROUTER_KEY;
  process.env.OPENROUTER_MODELS_URL = ENV_OPENROUTER_MODELS;
  process.env.ARTIFICIAL_ANALYSIS_API_KEY = ENV_AA_KEY;
  process.env.ARTIFICIAL_ANALYSIS_MODELS_URL = ENV_AA_MODELS;
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await cleanupCreated();
  restoreEnv("OPENROUTER_API_KEY", originalEnv.openRouter);
  restoreEnv("OPENROUTER_MODELS_URL", originalEnv.openRouterModels);
  restoreEnv("ARTIFICIAL_ANALYSIS_API_KEY", originalEnv.artificial);
  restoreEnv("ARTIFICIAL_ANALYSIS_MODELS_URL", originalEnv.artificialModels);
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function suffix(): string {
  return randomBytes(3).toString("hex");
}

function installFetch(handle: (call: FetchCall) => Response): FetchCall[] {
  const calls: FetchCall[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), headers: new Headers(init?.headers) };
    calls.push(call);
    return handle(call);
  });
  return calls;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function storedConnection(slug: string): Promise<ProviderConnectionDocument> {
  const doc = await db
    .collection<ProviderConnectionDocument>(PROVIDER_CONNECTIONS_COLLECTION)
    .findOne({ slug });
  if (!doc?.credentials.apiKey) throw new Error(`Provider source ${slug} has no stored API key`);
  return doc;
}

function storedApiKey(doc: ProviderConnectionDocument): string {
  return decryptSecret(doc.credentials.apiKey!);
}

async function createSource(
  input: Parameters<ProviderConnectionService["create"]>[0],
  providerSlugs: string[] = [],
): Promise<ProviderConnectionDocument> {
  const view = await new ProviderConnectionService(db).create(input, ctx);
  const doc = await storedConnection(input.slug);
  created.connectionIds.push(doc._id);
  created.providerSlugs.push(...providerSlugs);
  expect(view.apiKeyConfigured).toBe(true);
  expect(view.id).toBe(doc._id.toString());
  return doc;
}

async function runRefresh(
  connectionId: ObjectId,
  sources: RegistryRefreshSource[],
): Promise<NonNullable<Awaited<ReturnType<RegistryRefreshJobRepository["findById"]>>>> {
  const repo = new RegistryRefreshJobRepository(db);
  const job = await repo.insertQueued({
    createdBy: actorId,
    sources,
    trigger: "manual",
    providerConnectionId: connectionId,
    providerConnectionIds: [connectionId],
  });
  created.jobIds.push(job._id);
  await executeRegistryRefreshJob(db, job._id);
  const finished = await repo.findById(job._id);
  if (!finished) throw new Error("Refresh job disappeared");
  return finished;
}

async function cleanupCreated(): Promise<void> {
  if (created.providerSlugs.length) {
    const providers = await db
      .collection<{ _id: ObjectId }>(PROVIDERS_COLLECTION)
      .find({ slug: { $in: created.providerSlugs } }, { projection: { _id: 1 } })
      .toArray();
    const providerIds = providers.map((provider) => provider._id);
    if (providerIds.length) {
      await db.collection(STAGED_MODELS_COLLECTION).deleteMany({ providerId: { $in: providerIds } });
      await db.collection(PROVIDERS_COLLECTION).deleteMany({ _id: { $in: providerIds } });
    }
  }
  if (created.jobIds.length) {
    await db.collection(REGISTRY_REFRESH_OUTCOMES_COLLECTION).deleteMany({
      jobId: { $in: created.jobIds },
    });
    await db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).deleteMany({ _id: { $in: created.jobIds } });
  }
  const resourceIds = [...created.connectionIds, ...created.jobIds];
  if (resourceIds.length) {
    await db.collection(AUDIT_LOGS_COLLECTION).deleteMany({ resourceId: { $in: resourceIds } });
  }
  if (created.connectionIds.length) {
    await db.collection(PROVIDER_CONNECTIONS_COLLECTION).deleteMany({
      _id: { $in: created.connectionIds },
    });
  }
}

describe("registry refresh uses keys and URLs stored on the provider source", () => {
  it("fails an OpenRouter refresh when the stored key is rejected, even if the catalog would return models", async () => {
    const slug = `zz-or-bad-${suffix()}`;
    const doc = await createSource({
      name: "OpenRouter",
      slug,
      adapter: "openrouter",
      apiBaseUrl: "https://catalog.example.test/api/v1",
      apiKey: "bad-openrouter-key",
    });
    const calls = installFetch((call) => {
      if (call.url.endsWith("/key")) {
        return json(401, { error: { message: "Missing Authentication header", code: 401 } });
      }
      if (isOpenRouterModelsList(call.url)) {
        return json(200, {
          data: [{ id: "zzshouldnot/ingest", name: "Should not ingest" }],
        });
      }
      return json(500, { error: "unexpected" });
    });

    const finished = await runRefresh(doc._id, ["openrouter"]);
    const stored = await storedConnection(slug);

    expect(finished.status).toBe("failed");
    expect(finished.errorMessage).toBe(
      "OpenRouter: Authentication failed (401) due to a bad API key. The key stored on this provider source was rejected while verifying the API key (https://catalog.example.test/api/v1/key). Update the API key and refresh again.",
    );
    expect(finished.stats.totalFetched).toBe(0);
    expect(calls.map((call) => call.url)).toEqual(["https://catalog.example.test/api/v1/key"]);
    expect(calls[0]?.headers.get("authorization")).toBe(`Bearer ${storedApiKey(stored)}`);
    expect(calls[0]?.headers.get("authorization")).not.toBe(`Bearer ${ENV_OPENROUTER_KEY}`);
    expect(stored.apiBaseUrl).toBe("https://catalog.example.test/api/v1");
    expect(stored.lastRefreshAt ?? null).toBeNull();
    expect(
      await db.collection(STAGED_MODELS_COLLECTION).countDocuments({ identifier: "ingest" }),
    ).toBe(0);
  });

  it("refreshes OpenRouter from the stored key and models URL", async () => {
    const slug = `zz-or-good-${suffix()}`;
    const prefix = `zzsrc${suffix()}`;
    const modelId = `${prefix}/tiny-model`;
    const doc = await createSource(
      {
        name: "OpenRouter",
        slug,
        adapter: "openrouter",
        modelsUrl: "https://catalog.example.test/api/v1/models",
        apiKey: "sk-db-openrouter-good",
      },
      [prefix],
    );
    const calls = installFetch((call) => {
      if (call.url.endsWith("/key")) return json(200, { data: { label: "ok" } });
      if (call.url.endsWith("/endpoints")) {
        return json(200, {
          data: { endpoints: [{ provider_name: "Example Host", tag: "default" }] },
        });
      }
      if (isOpenRouterModelsList(call.url)) {
        return json(200, {
          data: [
            {
              id: modelId,
              name: "Tiny Model",
              architecture: { input_modalities: ["text"], output_modalities: ["text"] },
            },
          ],
        });
      }
      return json(500, { error: call.url });
    });

    const finished = await runRefresh(doc._id, ["openrouter"]);
    const stored = await storedConnection(slug);
    const key = storedApiKey(stored);

    expect(finished.status).toBe("completed");
    expect(finished.stats.totalFetched).toBe(1);
    expect(finished.stats.endpointsErrors).toBe(0);
    expect(calls.map((call) => call.url)).toEqual([
      "https://catalog.example.test/api/v1/key",
      "https://catalog.example.test/api/v1/models?output_modalities=all",
      `https://catalog.example.test/api/v1/models/${prefix}/tiny-model/endpoints`,
    ]);
    for (const call of calls) {
      expect(call.headers.get("authorization")).toBe(`Bearer ${key}`);
      expect(call.url.startsWith("https://env-catalog.example.test")).toBe(false);
    }
    const staged = await db.collection(STAGED_MODELS_COLLECTION).findOne({ identifier: "tiny-model" });
    expect(staged?.displayName).toBe("Tiny Model");
    expect(stored.lastRefreshAt).toBeInstanceOf(Date);
  });

  it("skips OpenRouter latest aliases and retires providers created from them", async () => {
    const slug = `zz-or-alias-${suffix()}`;
    const prefix = `zzalias${suffix()}`;
    const aliasSlug = `~zzalias${suffix()}`;
    const doc = await createSource(
      {
        name: "OpenRouter",
        slug,
        adapter: "openrouter",
        modelsUrl: "https://catalog.example.test/api/v1/models",
        apiKey: "sk-db-openrouter-alias",
      },
      [prefix, aliasSlug],
    );
    const aliasProvider = await db.collection(PROVIDERS_COLLECTION).insertOne({
      name: aliasSlug,
      slug: aliasSlug,
      status: "active",
      sourceKeys: { openrouter: aliasSlug },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const inferenceId = `${aliasSlug}/gpt-latest`;
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
      id: inferenceId,
      providerSlug: aliasSlug,
      status: "active",
      name: "GPT Latest",
    });
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      providerId: aliasProvider.insertedId,
      identifier: "gpt-latest",
      displayName: "GPT Latest",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    installFetch((call) => {
      if (call.url.endsWith("/key")) return json(200, { data: { label: "ok" } });
      if (call.url.endsWith("/endpoints")) {
        return json(200, { data: { endpoints: [{ provider_name: "Example Host", tag: "default" }] } });
      }
      if (isOpenRouterModelsList(call.url)) {
        return json(200, {
          data: [
            {
              id: `${prefix}/tiny-model`,
              name: "Tiny Model",
              architecture: { input_modalities: ["text"], output_modalities: ["text"] },
            },
            {
              id: "~openai/gpt-latest",
              name: "OpenAI: GPT Latest",
              architecture: { input_modalities: ["text"], output_modalities: ["text"] },
            },
          ],
        });
      }
      return json(500, { error: call.url });
    });

    try {
      const finished = await runRefresh(doc._id, ["openrouter"]);
      expect(finished.status).toBe("completed");
      expect(finished.stats.totalFetched).toBe(1);
      expect(
        await db.collection(STAGED_MODELS_COLLECTION).findOne({
          providerId: aliasProvider.insertedId,
          identifier: "gpt-latest",
        }),
      ).toMatchObject({ status: "inactive" });
      expect(
        await db.collection(PROVIDERS_COLLECTION).findOne({ _id: aliasProvider.insertedId }),
      ).toMatchObject({ status: "inactive" });
      expect(
        await db.collection(INFERENCE_MODELS_COLLECTION).findOne({ id: inferenceId }),
      ).toMatchObject({ status: "inactive" });
      expect(
        await db.collection(STAGED_MODELS_COLLECTION).findOne({ identifier: "tiny-model" }),
      ).toMatchObject({ displayName: "Tiny Model", status: "active" });
    } finally {
      await db.collection(INFERENCE_MODELS_COLLECTION).deleteMany({ id: inferenceId });
    }
  });

  it("skips OpenRouter @preset models and retires that provider", async () => {
    const slug = `zz-or-preset-${suffix()}`;
    const prefix = `zzpreset${suffix()}`;
    const doc = await createSource(
      {
        name: "OpenRouter",
        slug,
        adapter: "openrouter",
        modelsUrl: "https://catalog.example.test/api/v1/models",
        apiKey: "sk-db-openrouter-preset",
      },
      [prefix, "@preset"],
    );
    const presetProvider = await db.collection(PROVIDERS_COLLECTION).insertOne({
      name: "@preset",
      slug: "@preset",
      status: "active",
      sourceKeys: { openrouter: "@preset" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const inferenceId = "@preset/basic-preset-with-web-search";
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
      id: inferenceId,
      providerSlug: "@preset",
      status: "active",
      name: "Preset: Web Analyst",
    });
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      providerId: presetProvider.insertedId,
      identifier: "basic-preset-with-web-search",
      displayName: "Preset: Web Analyst",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    installFetch((call) => {
      if (call.url.endsWith("/key")) return json(200, { data: { label: "ok" } });
      if (call.url.endsWith("/endpoints")) {
        return json(200, { data: { endpoints: [{ provider_name: "Example Host", tag: "default" }] } });
      }
      if (isOpenRouterModelsList(call.url)) {
        return json(200, {
          data: [
            {
              id: `${prefix}/tiny-model`,
              name: "Tiny Model",
              architecture: { input_modalities: ["text"], output_modalities: ["text"] },
            },
            {
              id: inferenceId,
              name: "Preset: Web Analyst",
              architecture: { input_modalities: ["text"], output_modalities: ["text"] },
            },
          ],
        });
      }
      return json(500, { error: call.url });
    });

    try {
      const finished = await runRefresh(doc._id, ["openrouter"]);
      expect(finished.status).toBe("completed");
      expect(finished.stats.totalFetched).toBe(1);
      expect(
        await db.collection(PROVIDERS_COLLECTION).findOne({ _id: presetProvider.insertedId }),
      ).toMatchObject({ status: "inactive" });
      expect(
        await db.collection(STAGED_MODELS_COLLECTION).findOne({
          providerId: presetProvider.insertedId,
          identifier: "basic-preset-with-web-search",
        }),
      ).toMatchObject({ status: "inactive" });
      expect(
        await db.collection(INFERENCE_MODELS_COLLECTION).findOne({ id: inferenceId }),
      ).toMatchObject({ status: "inactive" });
      expect(
        await db.collection(STAGED_MODELS_COLLECTION).findOne({ identifier: "tiny-model" }),
      ).toMatchObject({ displayName: "Tiny Model", status: "active" });
      expect(
        await db.collection(PROVIDERS_COLLECTION).findOne({ slug: "@preset", status: "active" }),
      ).toBeNull();
    } finally {
      await db.collection(INFERENCE_MODELS_COLLECTION).deleteMany({ id: inferenceId });
    }
  });

  it("refreshes an OpenAI-compatible source with the stored key and models URL", async () => {
    const id = suffix();
    const slug = `zz-direct-${id}`;
    const catalog = `zz-catalog-${id}`;
    const doc = await createSource(
      {
        name: "Direct Host",
        slug,
        adapter: "openai-compatible",
        catalogProviderSlug: catalog,
        apiBaseUrl: "https://direct.example.test/v1",
        modelsUrl: "https://direct.example.test/v1/models",
        apiKey: "sk-db-direct",
      },
      [catalog],
    );
    const calls = installFetch((call) => {
      if (call.url === "https://direct.example.test/v1/models") {
        return json(200, { data: [{ id: "zz-tiny", name: "Tiny Direct" }] });
      }
      return json(401, { error: "wrong url" });
    });

    const finished = await runRefresh(doc._id, ["openai-compatible"]);
    const stored = await storedConnection(slug);

    expect(finished.status).toBe("completed");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(stored.modelsUrl);
    expect(calls[0]?.headers.get("authorization")).toBe(`Bearer ${storedApiKey(stored)}`);
    const staged = await db.collection(STAGED_MODELS_COLLECTION).findOne({ identifier: "zz-tiny" });
    expect(staged?.displayName).toBe("Tiny Direct");
  });

  it("fails a direct refresh when the stored key is rejected", async () => {
    const id = suffix();
    const slug = `zz-direct-bad-${id}`;
    const catalog = `zz-catalog-bad-${id}`;
    const doc = await createSource(
      {
        name: "Direct Host",
        slug,
        adapter: "openai-compatible",
        catalogProviderSlug: catalog,
        modelsUrl: "https://direct.example.test/v1/models",
        apiKey: "sk-db-direct-bad",
      },
      [catalog],
    );
    installFetch(() => json(401, { error: { message: "invalid api key" } }));

    const finished = await runRefresh(doc._id, ["openai-compatible"]);
    const stored = await storedConnection(slug);

    expect(finished.status).toBe("failed");
    expect(finished.errorMessage).toBe(
      "Direct Host: Authentication failed (401) due to a bad API key. The key stored on this provider source was rejected while listing models (https://direct.example.test/v1/models). Update the API key and refresh again.",
    );
    expect(stored.lastRefreshAt ?? null).toBeNull();
  });

  it("refreshes Anthropic with the stored key on x-api-key and the stored models URL", async () => {
    const id = suffix();
    const slug = `zz-anthropic-${id}`;
    const catalog = `zz-anthropic-catalog-${id}`;
    const doc = await createSource(
      {
        name: "Anthropic",
        slug,
        adapter: "anthropic",
        catalogProviderSlug: catalog,
        modelsUrl: "https://anthropic.example.test/v1/models",
        apiKey: "sk-ant-db",
      },
      [catalog],
    );
    const calls = installFetch(() =>
      json(200, { data: [{ id: "zz-claude", display_name: "ZZ Claude" }] }),
    );

    const finished = await runRefresh(doc._id, ["anthropic"]);
    const stored = await storedConnection(slug);

    expect(finished.status).toBe("completed");
    expect(calls[0]?.url).toBe(stored.modelsUrl);
    expect(calls[0]?.headers.get("x-api-key")).toBe(storedApiKey(stored));
    expect(calls[0]?.headers.get("anthropic-version")).toBe("2023-06-01");
    expect(calls[0]?.headers.get("authorization")).toBeNull();
  });

  it("fails an Artificial Analysis refresh when the stored key is rejected", async () => {
    const slug = `zz-aa-bad-${suffix()}`;
    const doc = await createSource({
      name: "Artificial Analysis",
      slug,
      adapter: "artificial-analysis",
      modelsUrl: "https://aa.example.test/api/v2/data/llms/models",
      apiKey: "aa-db-bad",
    });
    const calls = installFetch(() => json(401, { error: "unauthorized" }));

    const finished = await runRefresh(doc._id, ["artificial-analysis"]);
    const stored = await storedConnection(slug);

    expect(finished.status).toBe("failed");
    expect(finished.errorMessage).toBe(
      "Artificial Analysis: Authentication failed (401) due to a bad API key. The key stored on this provider source was rejected while listing models (https://aa.example.test/api/v2/data/llms/models). Update the API key and refresh again.",
    );
    expect(calls[0]?.url).toBe(stored.modelsUrl);
    expect(calls[0]?.headers.get("x-api-key")).toBe(storedApiKey(stored));
    expect(calls[0]?.headers.get("x-api-key")).not.toBe(ENV_AA_KEY);
    expect(stored.lastRefreshAt ?? null).toBeNull();
  });

  it("refreshes Artificial Analysis from the stored key and models URL", async () => {
    const slug = `zz-aa-good-${suffix()}`;
    const doc = await createSource({
      name: "Artificial Analysis",
      slug,
      adapter: "artificial-analysis",
      modelsUrl: "https://aa.example.test/api/v2/data/llms/models",
      apiKey: "aa-db-good",
    });
    const calls = installFetch((call) => {
      if (call.url === "https://aa.example.test/api/v2/data/llms/models") return json(200, { data: [] });
      return json(500, { error: call.url });
    });

    const finished = await runRefresh(doc._id, ["artificial-analysis"]);
    const stored = await storedConnection(slug);

    expect(finished.status).toBe("completed");
    expect(calls.map((call) => call.url)).toEqual([stored.modelsUrl]);
    expect(calls[0]?.headers.get("x-api-key")).toBe(storedApiKey(stored));
    expect(stored.lastRefreshAt).toBeInstanceOf(Date);
  });

  it("resolves inference credentials from the stored provider source", async () => {
    const id = suffix();
    const directSlug = `zz-infer-direct-${id}`;
    const orSlug = `zz-infer-or-${id}`;
    await createSource({
      name: "Direct Host",
      slug: directSlug,
      adapter: "openai-compatible",
      catalogProviderSlug: `zz-infer-catalog-${id}`,
      apiBaseUrl: "https://direct.example.test/v1",
      apiKey: "sk-db-infer-direct",
    });
    await createSource({
      name: "OpenRouter",
      slug: orSlug,
      adapter: "openrouter",
      apiBaseUrl: "https://catalog.example.test/api/v1",
      apiKey: "sk-db-infer-openrouter",
    });

    const directDoc = await storedConnection(directSlug);
    const openRouterDoc = await storedConnection(orSlug);
    const direct = await resolveInferenceCredentials(db, directDoc.catalogProviderSlug!);
    const aggregate = await resolveInferenceCredentials(db, `zz-unmatched-${id}`);

    expect(direct?.source).toBe("database");
    expect(direct?.apiKey).toBe(storedApiKey(directDoc));
    expect(direct?.apiBaseUrl).toBe(directDoc.apiBaseUrl);
    expect(direct?.adapter).toBe("openai-compatible");
    expect(aggregate?.source).toBe("database");
    expect(aggregate?.apiKey).toBe(storedApiKey(openRouterDoc));
    expect(aggregate?.apiBaseUrl).toBe(openRouterDoc.apiBaseUrl);
    expect(aggregate?.apiKey).not.toBe(ENV_OPENROUTER_KEY);
  });
});
