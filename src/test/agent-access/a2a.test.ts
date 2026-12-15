import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb } from "../helpers/mongodb.js";
import { API_KEYS_COLLECTION } from "../../lib/modules/api-key/api-key.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../lib/modules/organization/organization.schema.js";
import {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
} from "../../lib/modules/rbac/rbac.schema.js";
import { handleA2aRequest } from "../../lib/a2a/tasks.js";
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

function rawKey(): string {
  return `wsk_${"c".repeat(32)}`;
}

function services(): ToolServices {
  return {
    scoring: { previewTopN: async () => ({}) as never },
    analysis: { compareModels: async () => ({}) as never },
    matcher: {
      estimateForCategory: async () => ({}) as never,
      createAndRun: async () => ({ _id: matchId, status: "queued" }) as never,
      getQuickCompare: async () => ({ _id: matchId, status: "completed" }) as never,
      setWinner: async () => ({}) as never,
    },
    benchmarks: {
      getEstimatedCreditCost: async () => ({}) as never,
      createBenchmark: async () => ({ _id: new ObjectId(), status: "active" }) as never,
      runBenchmark: async () => ({ _id: new ObjectId(), status: "queued" }) as never,
      getBenchmark: async () => ({ _id: new ObjectId(), status: "queued" }) as never,
      getResults: async () => ({ results: [], total: 0, skip: 0, limit: 20 }),
    },
    billing: { getBalance: async () => 1, getBillingStatus: async () => ({}) as never },
    spend: { summarize: async () => ({ totalSpent: 0 }) as never },
    openPortal: async () => ({ url: "https://billing.example" }),
  };
}

async function send(raw: string, body: unknown, toolServices = services()) {
  return handleA2aRequest(
    new Request("http://localhost/api/a2a", {
      method: "POST",
      headers: { authorization: `Bearer ${raw}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    toolServices,
  );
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
  mockGetSession.mockResolvedValue(null);
  await db.collection("memberships").deleteMany({});
  await db.collection(ORGANIZATIONS_COLLECTION).deleteMany({});
  await db.collection(API_KEYS_COLLECTION).deleteMany({});
  await db.collection("a2aTasks").deleteMany({});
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
  await db.collection(API_KEYS_COLLECTION).insertOne({
    _id: new ObjectId(),
    organizationId: orgId,
    prefix: rawKey().slice(0, 8),
    hashedKey: createHash("sha256").update(rawKey()).digest("hex"),
    label: "a2a",
    scope: "organization",
    permissions: ["quickCompare.run", "billing.view"],
    createdBy: userId,
    status: "active",
    createdAt: new Date(),
  });
});

describe("A2A tasks", () => {
  it("refuses the API key of a suspended organization", async () => {
    await db.collection(ORGANIZATIONS_COLLECTION).updateOne({ _id: orgId }, { $set: { status: "suspended" } });
    const res = await send(rawKey(), { jsonrpc: "2.0", id: 1, method: "tasks/get", params: { id: "x" } });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("ORG_SUSPENDED");
  });

  it("reaches a completed matcher task from the service status", async () => {
    const created = await send(rawKey(), {
      jsonrpc: "2.0",
      id: 1,
      method: "message/send",
      params: {
        message: {
          metadata: {
            skill: "run-quick-compare",
            input: { projectId: new ObjectId().toString(), categoryId: "chat", prompt: "Hi" },
          },
        },
      },
    });
    const createdBody = (await created.json()) as { result: { id: string; status: string } };
    expect(createdBody.result.status).toBe("working");
    const fetched = await send(rawKey(), {
      jsonrpc: "2.0",
      id: 2,
      method: "tasks/get",
      params: { id: createdBody.result.id },
    });
    const fetchedBody = (await fetched.json()) as { result: { status: string } };
    expect(fetchedBody.result.status).toBe("completed");
  });

  it("rejects a benchmark task when the key lacks benchmark.run", async () => {
    const response = await send(rawKey(), {
      jsonrpc: "2.0",
      id: 3,
      method: "message/send",
      params: { message: { metadata: { skill: "run-benchmark", input: { benchmarkId: "x" } } } },
    });
    expect(response.status).toBe(403);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe("KEY_PERMISSION_DENIED");
  });
});
