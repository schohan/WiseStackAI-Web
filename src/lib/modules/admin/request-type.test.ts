import { describe, expect, it } from "vitest";
import { discoverControlPlaneOperations } from "./control-plane-console";
import { changesSomething, NAMED_REQUESTS, requestNameOf, requestTypeOf } from "./request-type";

const ORG = "/api/orgs/6b22e5aec31c70fd449e8f5c";
const operations = discoverControlPlaneOperations(
  import.meta.glob<string>("../../../pages/api/**/*.ts", { eager: true, query: "?raw", import: "default" }),
);

describe("requestTypeOf", () => {
  it.each([
    ["POST", "/api/auth/sign-up/email", "signups"],
    ["POST", "/api/orgs", "signups"],
    ["POST", "/api/auth/sign-in/email", "signin"],
    ["POST", `${ORG}/members/6b22e9de9ecfedd083e09647/password`, "signin"],
    ["POST", `${ORG}/invites`, "invites"],
    ["POST", "/api/invites/[redacted]", "invites"],
    ["GET", "/invites/[redacted]", "invites"],
    ["PUT", `${ORG}/members/6b22e9de9ecfedd083e09647`, "members"],
    ["POST", `${ORG}/billing/checkout`, "payments"],
    ["POST", "/api/webhooks/stripe", "payments"],
    ["POST", `${ORG}/webhooks`, "integrations"],
    ["POST", `${ORG}/quick-compare`, "comparisons"],
    ["POST", `${ORG}/quick-compare/6b243c339ecfedd083e0973c/watch/check`, "watches"],
    ["PUT", "/api/admin/organizations/6b22e5aec31c70fd449e8f5c", "admin"],
    ["GET", "/app/projects", "pages"],
  ])("%s %s is %s", (method, path, type) => {
    expect(requestTypeOf({ method, path })).toBe(type);
  });

  it("goes by the job when no request is known", () => {
    expect(requestTypeOf({ jobType: "benchmark_run" })).toBe("benchmarks");
    expect(requestTypeOf({})).toBe("other");
  });

  it("has a type for every API route", () => {
    const untyped = operations.filter(({ method, path }) => requestTypeOf({ method, path }) === "other").map(({ path }) => path);
    expect([...new Set(untyped)].sort()).toEqual(["/api/healthz", "/api/readyz"]);
  });
});

describe("requestNameOf", () => {
  it("names the requests support asks about", () => {
    expect(requestNameOf({ method: "POST", path: `${ORG}/invites` })).toBe("Invite someone");
    expect(requestNameOf({ method: "GET", path: `${ORG}/invites` })).toBeNull();
    expect(requestNameOf({ jobType: "quick_compare" })).toBe("Quick compare job");
  });

  it("names only routes that exist", () => {
    const routes = operations.map(({ method, path }) => `${method} ${path.replace(/\{[^}]+\}/g, "*")}`);
    const missing = NAMED_REQUESTS.map(([method, path]) => `${method} ${path}`).filter(
      (named) => !routes.includes(named) && !named.includes("/api/auth/") && named !== "GET /invites/*",
    );
    expect(missing).toEqual([]);
  });
});

it("tells changes from reads", () => {
  expect(changesSomething({ method: "GET", path: "/app" })).toBe(false);
  expect(changesSomething({ method: "DELETE", path: ORG })).toBe(true);
  expect(changesSomething({ jobType: "quick_compare" })).toBe(true);
});
