import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { ASSUMED_ORG_COOKIE_NAME } from "../../../lib/app-user-context";
import {
  ASSUME_ORG_PATH,
  ASSUMED_ORG_HOME,
  assumeOrg,
  assumeOrgAndOpenApp,
  clearAssumedOrg,
} from "../../../lib/assume-org-api";

/**
 * The admin tenant page posted `{ organizationId }` to POST /api/superadmin/assume-org, which reads
 * `orgId`, so "Assume organization" always got a 400. Both UI callers now build the request with
 * lib/assume-org-api.ts. These tests send that exact request through the real route.
 */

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
    requireAuth: async () => ({ user: { id: superadminId.toString() }, session: {} }),
    requireSuperadmin: async () =>
      superadminAllowed.value
        ? undefined
        : new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
  };
});

/** Stands in for the browser's fetch: hands the request to the route handler. */
async function routeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  expect(String(input)).toBe(ASSUME_ORG_PATH);
  const { POST } = await import("../../../pages/api/superadmin/assume-org.js");
  return POST({
    request: new Request(`http://localhost${ASSUME_ORG_PATH}`, init),
  } as unknown as import("astro").APIContext);
}

function setCookies(res: Response): string[] {
  return res.headers.getSetCookie();
}

let orgId: ObjectId;

beforeAll(async () => {
  testDbRef.current = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  superadminAllowed.value = true;
  vi.stubGlobal("fetch", vi.fn(routeFetch));
  orgId = new ObjectId();
  await testDbRef.current!.collection("organizations").insertOne({
    _id: orgId,
    name: "Acme",
    slug: "acme",
    status: "active",
  });
});

describe("assume an organization (tenant page and header switcher)", () => {
  it("assumeOrg sets the assumed-org cookie for that organization", async () => {
    const res = await assumeOrg(orgId.toString());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, assumedOrgId: orgId.toString() });
    expect(setCookies(res)).toEqual(
      expect.arrayContaining([expect.stringContaining(`${ASSUMED_ORG_COOKIE_NAME}=${orgId.toString()};`)]),
    );
  });

  it("clearAssumedOrg expires the assumed-org cookie", async () => {
    const res = await clearAssumedOrg();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, assumedOrgId: null });
    expect(setCookies(res)).toEqual(
      expect.arrayContaining([expect.stringMatching(new RegExp(`^${ASSUMED_ORG_COOKIE_NAME}=;.*Max-Age=0`))]),
    );
  });

  it("refuses the old tenant-page body, { organizationId }", async () => {
    const res = await routeFetch(ASSUME_ORG_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: orgId.toString() }),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("VALIDATION_ERROR");
  });

  it("answers 404 for an organization that doesn't exist", async () => {
    const res = await assumeOrg(new ObjectId().toString());
    expect(res.status).toBe(404);
  });

  it("refuses a caller who is not a superadmin", async () => {
    superadminAllowed.value = false;
    const res = await assumeOrg(orgId.toString());
    expect(res.status).toBe(403);
    expect(setCookies(res)).toEqual([]);
  });

});

describe("assumeOrgAndOpenApp (tenants list rows and tenant page)", () => {
  it("assumes the organization, then opens the app", async () => {
    const open = vi.fn();

    expect(await assumeOrgAndOpenApp(orgId.toString(), open)).toBe(true);

    expect(open).toHaveBeenCalledWith(ASSUMED_ORG_HOME);
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({ orgId: orgId.toString() });
  });

  it("opens nothing when the route refuses", async () => {
    const open = vi.fn();
    superadminAllowed.value = false;

    expect(await assumeOrgAndOpenApp(orgId.toString(), open)).toBe(false);
    expect(await assumeOrgAndOpenApp(new ObjectId().toString(), open)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it("opens nothing when the request fails", async () => {
    const open = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));

    expect(await assumeOrgAndOpenApp(orgId.toString(), open)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});
