import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";

const superadminId = new ObjectId();
const testDbRef = { current: null as import("mongodb").Db | null };
const superadminAllowed = { value: true };

vi.mock("../../../lib/db-config", () => ({
  getMongoDb: () => {
    if (!testDbRef.current) throw new Error("Test db not set");
    return testDbRef.current;
  },
}));

vi.mock("../../../lib/middleware", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/middleware")>();
  return {
    ...actual,
    requireAuth: () => ({ user: { id: superadminId.toString() }, session: {} }),
    requireSuperadmin: async () =>
      superadminAllowed.value
        ? undefined
        : new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
  };
});

beforeAll(async () => {
  testDbRef.current = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  superadminAllowed.value = true;
});

describe("POST /api/admin/jobs", () => {
  it("rejects a job with no schedule", async () => {
    const { POST } = await import("../../../pages/api/admin/jobs/index.js");
    const res = await POST({
      request: new Request("http://localhost/api/admin/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Nightly refresh",
          type: "registry_refresh",
          providerConnectionIds: [new ObjectId().toString()],
        }),
      }),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/schedule is required/i);
  });

  it("rejects a caller who is not a superadmin", async () => {
    superadminAllowed.value = false;
    const { POST } = await import("../../../pages/api/admin/jobs/index.js");
    const res = await POST({
      request: new Request("http://localhost/api/admin/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Nightly refresh" }),
      }),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(403);
  });
});
