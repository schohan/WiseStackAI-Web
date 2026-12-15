import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { setupTestDb, teardownTestDb } from "../helpers/mongodb.js";
import { listCapabilities } from "../../lib/agent-access/catalog.js";
import { API_KEYS_COLLECTION } from "../../lib/modules/api-key/api-key.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../lib/modules/organization/organization.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../lib/modules/system-config/system-config.schema.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../lib/features/billing/workflows/accounts/billing.schema.js";
import { InsufficientCreditsError } from "../../lib/features/billing/workflows/accounts/billing.schema.js";
import {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
} from "../../lib/modules/rbac/rbac.schema.js";
import { handleMcpRequest } from "../../pages/api/mcp.js";
import type { ToolServices } from "../../lib/mcp/execute-tool.js";

const mockGetSession = vi.fn();
vi.mock("../../lib/auth", () => ({
  getAuth: () => ({ api: { getSession: mockGetSession } }),
}));

let db: Db;
vi.mock("../../lib/db-config", () => ({
  getMongoDb: () => db,
}));

const userId = new ObjectId();
const orgId = new ObjectId();
const matchId = new ObjectId();
const benchmarkId = new ObjectId();
let getQuickCompareCalls = 0;

function rawKey(label: string): string {
  return `wsk_${label.padEnd(32, "b").slice(0, 32)}`;
}

async function insertKey(raw: string, permissions: string[]) {
  await db.collection(API_KEYS_COLLECTION).insertOne({
    _id: new ObjectId(),
    organizationId: orgId,
    prefix: raw.slice(0, 8),
    hashedKey: createHash("sha256").update(raw).digest("hex"),
    label: "mcp",
    scope: "organization",
    permissions,
    createdBy: userId,
    status: "active",
    createdAt: new Date(),
  });
}

function services(options?: { credits?: boolean }): ToolServices {
  return {
    scoring: { previewTopN: async () => ({ models: [], totalMatching: 0 }) as never },
    analysis: { compareModels: async () => ({}) as never },
    matcher: {
      estimateForCategory: async () => ({ modelCount: 1, creditsEstimated: 1, balance: 1, sufficient: true }),
      createAndRun: async () => {
        if (options?.credits) throw new InsufficientCreditsError(0, 12);
        return { _id: matchId, status: "queued" } as never;
      },
      getQuickCompare: async () => {
        getQuickCompareCalls += 1;
        return { _id: matchId, status: "completed" } as never;
      },
      setWinner: async () => ({}) as never,
    },
    benchmarks: {
      getEstimatedCreditCost: async () => ({}) as never,
      createBenchmark: async () => ({ _id: benchmarkId, status: "active" }) as never,
      runBenchmark: async () => ({ _id: benchmarkId, status: "queued", runId: "run_1" }) as never,
      getBenchmark: async () => ({ _id: benchmarkId, status: "completed" }) as never,
      getResults: async () => ({ results: [], total: 0, skip: 0, limit: 100 }),
    },
    billing: { getBalance: async () => 42, getBillingStatus: async () => ({ creditBalance: 42 }) as never },
    spend: { summarize: async () => ({ totalSpent: 0 }) as never },
    openPortal: async () => ({ url: "https://billing.example/portal" }),
  };
}

async function connect(raw: string, toolServices?: ToolServices | "live") {
  const injected = toolServices === "live" ? undefined : (toolServices ?? services());
  const transport = new StreamableHTTPClientTransport(new URL("http://mcp.test/api/mcp"), {
    fetch: (url, init) => handleMcpRequest(new Request(url, init), injected),
    requestInit: { headers: { authorization: `Bearer ${raw}` } },
  });
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

beforeAll(async () => {
  db = await setupTestDb();
  const permDocs = PERMISSION_DEFINITIONS.map((permission) => ({
    _id: new ObjectId(),
    key: permission.key,
    description: permission.description,
    createdAt: new Date(),
  }));
  await db.collection("permissions").insertMany(permDocs);
  const permMap = new Map(permDocs.map((permission) => [permission.key, permission._id]));
  const roleDocs = ROLE_DEFINITIONS.map((role) => ({
    _id: new ObjectId(),
    name: role.name,
    scope: role.scope,
    description: role.description,
    isSystem: true,
    createdAt: new Date(),
  }));
  await db.collection("roles").insertMany(roleDocs);
  const roleMap = new Map(roleDocs.map((role) => [role.name, role._id]));
  await db.collection("rolePermissions").insertMany(
    ROLE_DEFINITIONS.flatMap((role) =>
      role.permissions.map((key) => ({ roleId: roleMap.get(role.name), permissionId: permMap.get(key) })),
    ),
  );
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  mockGetSession.mockReset();
  mockGetSession.mockResolvedValue(null);
  getQuickCompareCalls = 0;
  await db.collection("memberships").deleteMany({});
  await db.collection(ORGANIZATIONS_COLLECTION).deleteMany({});
  await db.collection(API_KEYS_COLLECTION).deleteMany({});
  await db.collection(BILLING_ACCOUNTS_COLLECTION).deleteMany({});
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Org",
    slug: "org",
    ownerId: userId,
    plan: "starter",
    settings: {},
    featureFlags: { enableApiAccess: true },
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection("memberships").insertOne({
    userId,
    organizationId: orgId,
    teamId: null,
    roleId: (await db.collection("roles").findOne({ name: "org_admin" }))!._id,
    createdAt: new Date(),
  });
  await db.collection(SYSTEM_CONFIG_COLLECTION).updateOne(
    { key: "enableCustomBenchmark", scope: "global" },
    {
      $set: {
        key: "enableCustomBenchmark",
        value: { mode: "all", tenantIds: [] },
        valueType: "json",
        scope: "global",
      },
    },
    { upsert: true },
  );
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "starter",
    creditBalance: 42,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

describe("MCP server", () => {
  it("lists the catalog tools", async () => {
    const raw = rawKey("list");
    await insertKey(raw, ["billing.view", "quickCompare.run", "benchmark.run"]);
    const client = await connect(raw);
    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual(
      listCapabilities().map((entry) => entry.mcpTool).sort(),
    );
    await client.close();
  });

  it("returns the credit balance", async () => {
    const raw = rawKey("credits");
    await insertKey(raw, ["billing.view"]);
    const client = await connect(raw, "live");
    const result = await client.callTool({ name: "get_credits", arguments: {} });
    expect(result.isError).not.toBe(true);
    const text = (result.content as { text: string }[])[0].text;
    expect(JSON.parse(text).balance).toBe(42);
    await client.close();
  });

  it("returns matcher and benchmark ids without polling", async () => {
    const raw = rawKey("runs");
    await insertKey(raw, ["quickCompare.run", "benchmark.run"]);
    const client = await connect(raw);
    const match = await client.callTool({
      name: "run_quick_compare",
      arguments: { projectId: new ObjectId().toString(), categoryId: "chat", prompt: "Hi" },
    });
    const benchmark = await client.callTool({
      name: "run_benchmark",
      arguments: { benchmarkId: benchmarkId.toString() },
    });
    expect(JSON.parse((match.content as { text: string }[])[0].text).matchId).toBe(matchId.toString());
    expect(JSON.parse((benchmark.content as { text: string }[])[0].text).benchmarkId).toBe(
      benchmarkId.toString(),
    );
    expect(getQuickCompareCalls).toBe(0);
    await client.close();
  });

  it("returns INSUFFICIENT_CREDITS from a run", async () => {
    const raw = rawKey("poor");
    await insertKey(raw, ["quickCompare.run"]);
    const client = await connect(raw, services({ credits: true }));
    const result = await client.callTool({
      name: "run_quick_compare",
      arguments: { projectId: new ObjectId().toString(), categoryId: "chat", prompt: "Hi" },
    });
    expect(result.isError).toBe(true);
    expect((result.content as { text: string }[])[0].text).toContain("INSUFFICIENT_CREDITS");
    await client.close();
  });

  it("blocks a key that lacks quickCompare.run", async () => {
    const raw = rawKey("readonly");
    await insertKey(raw, ["quickCompare.read"]);
    const client = await connect(raw);
    const result = await client.callTool({
      name: "run_quick_compare",
      arguments: { projectId: new ObjectId().toString(), categoryId: "chat", prompt: "Hi" },
    });
    expect(result.isError).toBe(true);
    expect((result.content as { text: string }[])[0].text).toContain("KEY_PERMISSION_DENIED");
    await client.close();
  });
});
