import { ObjectId, type Db } from "mongodb";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setupTestDb, teardownTestDb } from "../../../../../test/helpers/mongodb";
import { artificialAnalysis } from "../../../../config";
import { RegistryRefreshJobRepository } from "../job-management/registry-refresh-job.repository";
import {
  emptyRegistryRefreshStats,
  REGISTRY_REFRESH_JOBS_COLLECTION,
} from "../job-management/registry-refresh.schema";
import { encryptSecret } from "./credentials-crypto";
import { checkProviderConnection, withLatestSourceSyncAttempts } from "./provider-connection-health";
import type { ProviderConnectionDocument } from "./provider-connection.schema";
import { toProviderConnectionView } from "./provider-connection.view";

function source(values: Partial<ProviderConnectionDocument> = {}): ProviderConnectionDocument {
  return {
    _id: new ObjectId(),
    name: "Example source",
    slug: "example",
    adapter: "openrouter",
    description: "",
    status: "inactive",
    credentials: {},
    createdAt: new Date(),
    updatedAt: new Date(),
    ...values,
  };
}

function credentials(apiKey: string) {
  vi.stubEnv("PROVIDER_CREDENTIALS_KEY", Buffer.alloc(32, 15).toString("base64"));
  return { apiKey: encryptSecret(apiKey) };
}

afterEach(() => vi.unstubAllEnvs());

describe("provider source connection tests", () => {
  it("authenticates against the configured OpenRouter source before counting matching models", async () => {
    const connection = source({
      credentials: credentials("test-key"),
      modelsUrl: "https://openrouter.example/api/v1/models",
      modelCreatorKeys: ["example"],
    });
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: {} }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: "example/one" }, { id: "other/two" }] }));

    await expect(checkProviderConnection(connection, request)).resolves.toEqual({
      modelCount: 1,
      connectionUpdatedAt: connection.updatedAt.toISOString(),
    });
    expect(request.mock.calls.map(([url]) => String(url))).toEqual([
      "https://openrouter.example/api/v1/key",
      "https://openrouter.example/api/v1/models?output_modalities=all",
    ]);
    for (const [, init] of request.mock.calls) {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-key");
      expect(init?.redirect).toBe("error");
    }
  });

  it("stops on a rejected OpenRouter key without disclosing provider response text", async () => {
    const connection = source({ credentials: credentials("secret") });
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("Provider echoed secret", { status: 401 }));

    await expect(checkProviderConnection(connection, request)).rejects.toMatchObject({
      code: "AUTH_FAILED",
      message: "The provider rejected these credentials. Check the API key and its permissions.",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("checks the Anthropic catalog with its native authentication headers", async () => {
    const connection = source({
      adapter: "anthropic",
      apiBaseUrl: "https://anthropic.example/v1",
      credentials: credentials("test-key"),
    });
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [{ id: "example-model" }] }));

    await expect(checkProviderConnection(connection, request)).resolves.toMatchObject({ modelCount: 1 });
    const [url, init] = request.mock.calls[0]!;
    expect(String(url)).toBe("https://anthropic.example/v1/models");
    expect(new Headers(init?.headers).get("x-api-key")).toBe("test-key");
    expect(new Headers(init?.headers).get("anthropic-version")).toBe("2023-06-01");
    expect(init?.redirect).toBe("error");
  });

  it("uses the enrichment environment key only for the configured endpoint", async () => {
    vi.stubEnv("ARTIFICIAL_ANALYSIS_API_KEY", "environment-key");
    const connection = source({ adapter: "artificial-analysis", modelsUrl: "https://example.net/models" });
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: [{ slug: "example" }] }));
    await expect(checkProviderConnection(connection, request)).rejects.toMatchObject({ code: "SETUP_REQUIRED" });
    expect(request).not.toHaveBeenCalled();

    connection.modelsUrl = artificialAnalysis.modelsUrl;
    await expect(checkProviderConnection(connection, request)).resolves.toMatchObject({ modelCount: 1 });
    const [, init] = request.mock.calls[0]!;
    expect(new Headers(init?.headers).get("x-api-key")).toBe("environment-key");
    expect(init?.redirect).toBe("error");
  });

  it("requires an inference base URL even if a separate direct catalog URL exists", async () => {
    const connection = source({
      adapter: "openai-compatible",
      modelsUrl: "https://example.net/v1/models",
      credentials: credentials("test-key"),
    });
    const request = vi.fn<typeof fetch>();

    await expect(checkProviderConnection(connection, request)).rejects.toMatchObject({ code: "SETUP_REQUIRED" });
    expect(request).not.toHaveBeenCalled();
  });
});

describe("source sync attempts", () => {
  let db: Db;

  beforeAll(async () => {
    db = await setupTestDb();
  });

  afterAll(teardownTestDb);

  it("reports source-specific status for the latest mixed run and a later queued job", async () => {
    const jobs = new RegistryRefreshJobRepository(db);
    const input = { createdBy: new ObjectId(), sources: ["openrouter"] as const, trigger: "manual" as const };
    const success = source();
    const failure = source();
    const queued = source();
    const neverSynced = source();
    const mixed = await jobs.insertQueued({
      ...input,
      sources: [...input.sources],
      providerConnectionIds: [success._id, failure._id, queued._id],
    });
    await jobs.markCompleted(mixed._id, emptyRegistryRefreshStats(), [failure._id]);
    const later = await jobs.insertQueued({ ...input, sources: [...input.sources], providerConnectionId: queued._id });
    success.lastRefreshAt = new Date();
    success.lastRefreshJobId = mixed._id;

    const results = await withLatestSourceSyncAttempts(
      db,
      [success, failure, queued, neverSynced].map(toProviderConnectionView),
    );
    expect(results.map(({ latestSyncAttempt }) => latestSyncAttempt?.status ?? null)).toEqual([
      "completed", "failed", "queued", null,
    ]);
    expect(results[0]?.lastRefreshAt).toBe(success.lastRefreshAt.toISOString());
    expect(results[1]?.lastRefreshAt).toBeNull();
    expect(results[2]?.latestSyncAttempt?.jobId).toBe(later._id.toHexString());
  });

  it("uses the source's last success when older mixed jobs have no per-source outcome", async () => {
    const successful = source();
    const failed = source();
    const job = await new RegistryRefreshJobRepository(db).insertQueued({
      createdBy: new ObjectId(),
      sources: ["openrouter", "anthropic"],
      trigger: "scheduled",
      providerConnectionIds: [successful._id, failed._id],
    });
    await db.collection(REGISTRY_REFRESH_JOBS_COLLECTION).updateOne(
      { _id: job._id },
      { $set: { status: "completed", completedAt: new Date() } },
    );
    successful.lastRefreshAt = new Date();
    successful.lastRefreshJobId = job._id;

    const results = await withLatestSourceSyncAttempts(db, [successful, failed].map(toProviderConnectionView));
    expect(results.map(({ latestSyncAttempt }) => latestSyncAttempt?.status)).toEqual(["completed", "failed"]);
  });
});
