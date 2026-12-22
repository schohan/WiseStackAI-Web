import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext, MiddlewareNext } from "astro";

const database = vi.hoisted(() => ({ reachable: true, problem: null as object | null }));

vi.mock("astro:middleware", () => ({ defineMiddleware: (handler: unknown) => handler }));
vi.mock("../../lib/shared/telemetry", () => ({ startTelemetry: async () => {} }));
vi.mock("../../lib/shared/dependency-log", () => ({ watchOutgoingCalls: () => {}, watchDatabase: () => {} }));
vi.mock("../../lib/auth", () => ({ getAuth: () => ({ api: { getSession: async () => null } }) }));
vi.mock("../../lib/db-config", () => ({
  startMongoConnection: () => {},
  getMongoDb: () => ({}),
  isDatabaseReachable: async () => database.reachable,
  getDatabaseProblem: () => database.problem,
}));

import { onRequest } from "../../middleware";

const html = (body: BodyInit, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/html" } });

function visit(path: string, render: () => Promise<Response>) {
  const url = new URL(path, "http://localhost");
  const next = vi.fn((rewrite?: unknown) => (rewrite ? Promise.resolve(html("be right back", 503)) : render()));
  const context = { url, request: new Request(url), routePattern: path, isPrerendered: false };
  const response = onRequest(context as unknown as APIContext, next as unknown as MiddlewareNext) as Promise<Response>;
  return { next, response };
}

/** A page that fails after its first part has rendered. */
const brokenPage = async () =>
  html(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("<nav>"));
        setTimeout(() => controller.error(new Error("Failed to get session")), 0);
      },
    }),
  );

describe("requests while the database is down", () => {
  beforeEach(() => {
    database.reachable = false;
    database.problem = { database: "app", error: new Error("connect ECONNREFUSED") };
  });

  it.each(["/app", "/app/projects", "/login", "/register", "/invites/abc"])("shows the 503 page for %s", async (path) => {
    const { next, response } = visit(path, async () => html("page"));
    expect((await response).status).toBe(503);
    expect(next).toHaveBeenCalledExactlyOnceWith("/503");
  });

  it("answers an API call with a code and no internals", async () => {
    const { next, response } = visit("/api/orgs", async () => html("page"));
    const answer = await response;
    expect(answer.status).toBe(503);
    expect(answer.headers.get("Retry-After")).toBe("30");
    expect(answer.headers.get("x-request-id")).toBeTruthy();
    const body = await answer.json();
    expect(body.code).toBe("DB_UNAVAILABLE");
    expect(body.error).not.toMatch(/database|mongo|session/i);
    expect(next).not.toHaveBeenCalled();
  });

  it("still serves public pages", async () => {
    const answer = await visit("/pricing", async () => html("pricing")).response;
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe("pricing");
  });

  it("replaces a page the lost connection broke halfway", async () => {
    database.reachable = true;
    const answer = await visit("/app", brokenPage).response;
    expect(answer.status).toBe(503);
    expect(await answer.text()).toBe("be right back");
  });
});

describe("a page that breaks halfway for another reason", () => {
  it("fails before anything is sent, so Astro draws the 500 page", async () => {
    database.reachable = true;
    database.problem = null;
    await expect(visit("/app", brokenPage).response).rejects.toThrow("Failed to get session");
  });
});
