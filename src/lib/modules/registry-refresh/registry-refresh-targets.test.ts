import { randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../../test/helpers/mongodb";
import { PROVIDER_CONNECTIONS_COLLECTION } from "../provider-connections/provider-connection.schema";
import { ProviderConnectionService } from "../provider-connections/provider-connection.service";
import { resolveRefreshApiKey } from "../provider-connections/resolve-credentials";
import type { ProviderConnectionDocument } from "../provider-connections/provider-connection.schema";
import { planRegistryRefresh } from "./registry-refresh.service";
import { RegistryRefreshValidationError } from "./registry-refresh.schema";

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

describe("registry refresh targets", () => {
  it("refreshes OpenRouter as one source ahead of direct providers", async () => {
    const service = new ProviderConnectionService(db);
    await service.create(
      {
        name: "Mistral Direct",
        slug: "mistral-direct",
        adapter: "openai-compatible",
        catalogProviderSlug: "mistral",
        apiBaseUrl: "https://api.mistral.ai/v1",
        apiKey: "sk-mistral",
      },
      ctx,
    );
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

    const planned = await planRegistryRefresh(db, { allSources: true });
    expect(planned.map((row) => row.slug)).toEqual(["openrouter", "mistral-direct"]);
  });

  it("rejects an OpenRouter source that only has an environment key", async () => {
    process.env.OPENROUTER_API_KEY = "sk-env-openrouter";
    const service = new ProviderConnectionService(db);
    const created = await service.create(
      {
        name: "OpenRouter",
        slug: "openrouter",
        adapter: "openrouter",
        apiBaseUrl: "https://openrouter.ai/api/v1",
      },
      ctx,
    );

    await expect(
      planRegistryRefresh(db, { providerConnectionIds: [new ObjectId(created.id)] }),
    ).rejects.toBeInstanceOf(RegistryRefreshValidationError);

    const stored = await db.collection<ProviderConnectionDocument>(PROVIDER_CONNECTIONS_COLLECTION).findOne({
      slug: "openrouter",
    });
    expect(stored).toBeTruthy();
    expect(resolveRefreshApiKey(stored as ProviderConnectionDocument)).toBeUndefined();
  });

  it("refreshes one direct provider that OpenRouter does not cover", async () => {
    const service = new ProviderConnectionService(db);
    await service.create(
      {
        name: "OpenRouter",
        slug: "openrouter",
        adapter: "openrouter",
        apiKey: "sk-db-openrouter",
      },
      ctx,
    );
    const direct = await service.create(
      {
        name: "Together",
        slug: "together",
        adapter: "openai-compatible",
        catalogProviderSlug: "together",
        apiBaseUrl: "https://api.together.xyz/v1",
        apiKey: "sk-together",
      },
      ctx,
    );

    const planned = await planRegistryRefresh(db, {
      providerConnectionIds: [new ObjectId(direct.id)],
    });
    expect(planned.map((row) => row.slug)).toEqual(["together"]);
  });

  it("leaves inactive sources out of refresh all", async () => {
    const service = new ProviderConnectionService(db);
    const created = await service.create(
      {
        name: "OpenRouter",
        slug: "openrouter",
        adapter: "openrouter",
        apiKey: "sk-db-openrouter",
        status: "inactive",
      },
      ctx,
    );
    await service.create(
      {
        name: "Together",
        slug: "together",
        adapter: "openai-compatible",
        catalogProviderSlug: "together",
        apiBaseUrl: "https://api.together.xyz/v1",
        apiKey: "sk-together",
      },
      ctx,
    );

    const planned = await planRegistryRefresh(db, { allSources: true });
    expect(planned.map((row) => row.slug)).toEqual(["together"]);
    await expect(
      planRegistryRefresh(db, { providerConnectionIds: [new ObjectId(created.id)] }),
    ).rejects.toThrow(/Activate OpenRouter/);
  });
});
