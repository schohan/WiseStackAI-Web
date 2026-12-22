import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { APIContext } from "astro";
import { ObjectId, type Db } from "mongodb";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";

const dbRef = { current: null as Db | null };
const superadmin = { allowed: true };

vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => dbRef.current }));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: () => ({ user: { id: new ObjectId().toString() }, session: {} }),
  requireSuperadmin: async () => (superadmin.allowed ? undefined : Response.json({ error: "Forbidden" }, { status: 403 })),
}));

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wisestack-logs-api-"));
const acme = new ObjectId();
const ada = new ObjectId();
const now = Date.now();

beforeAll(async () => {
  vi.stubEnv("LOG_DIR", directory);
  vi.stubEnv("LOG_FILE_NAME", "wisestack.log");
  dbRef.current = await setupTestDb();
  await clearTestDb();
  await dbRef.current.collection("organizations").insertOne({ _id: acme, name: "Acme (EU)", slug: "acme-eu" });
  await dbRef.current.collection("users").insertOne({ _id: ada, email: "ada@acme.test" });
  await dbRef.current.collection("memberships").insertOne({ userId: ada, organizationId: acme });
  const base = { level: 30, time: now, status: 200, durationMs: 5, msg: "request" };
  const lines = [
    { ...base, requestId: "sign-in", userId: ada.toString(), method: "POST", path: "/api/auth/sign-in/email" },
    { ...base, requestId: "invite", orgId: acme.toString(), userId: ada.toString(), method: "POST", path: `/api/orgs/${acme}/invites` },
    { ...base, requestId: "other", orgId: new ObjectId().toString(), method: "GET", path: "/app" },
  ];
  fs.writeFileSync(path.join(directory, "wisestack.log"), lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  fs.rmSync(directory, { recursive: true, force: true });
  await teardownTestDb();
});

async function list(query: string) {
  const { GET } = await import("../../../pages/api/admin/logs/index.js");
  const res = await GET({ request: new Request(`http://localhost/api/admin/logs?${query}`) } as unknown as APIContext);
  return { status: res.status, body: await res.json() };
}
const idsFor = async (query: string) => (await list(query)).body.requests.map(({ id }: { id: string }) => id).sort();

describe("GET /api/admin/logs", () => {
  it("finds a customer by part of the name, by slug and by id", async () => {
    for (const org of ["acme (eu", "acme-eu", acme.toString()]) {
      expect(await idsFor(`org=${encodeURIComponent(org)}`)).toEqual(["invite", "sign-in"]);
    }
    expect((await list("org=nobody")).body).toMatchObject({ total: 0, matched: { orgs: [] } });
  });

  it("finds a user by email or id, and shows names for the ids", async () => {
    expect(await idsFor("user=ada@acme")).toEqual(["invite", "sign-in"]);
    const { body } = await list(`user=${ada}&type=invites`);
    expect(body.requests).toHaveLength(1);
    expect(body.names).toEqual({ [acme.toString()]: "Acme (EU)", [ada.toString()]: "ada@acme.test" });
  });

  it("lists single lines", async () => {
    expect((await list("view=lines")).body.entries).toHaveLength(3);
  });

  it("answers one request, or 404", async () => {
    const { GET } = await import("../../../pages/api/admin/logs/[requestId].js");
    const get = (requestId: string) => GET({ params: { requestId }, request: new Request("http://localhost/") } as unknown as APIContext);
    expect(await (await get("invite")).json()).toMatchObject({ request: { name: "Invite someone" }, total: 1 });
    expect((await get("nothing")).status).toBe(404);
  });

  it("is for superadmins only", async () => {
    superadmin.allowed = false;
    const { GET } = await import("../../../pages/api/admin/logs/[requestId].js");
    expect((await list("")).status).toBe(403);
    expect((await GET({ params: { requestId: "invite" }, request: new Request("http://localhost/") } as unknown as APIContext)).status).toBe(403);
    superadmin.allowed = true;
  });
});
