import { describe, expect, it } from "vitest";
import { checkEnv } from "./env-check";
import { databaseTargetProblems } from "./migrate";

const base = {
  NODE_ENV: "production",
  DATABASE_URL: "mongodb://mongo:27017/wisestack_local",
  BETTER_AUTH_SECRET: "s",
  BETTER_AUTH_URL: "https://example.test",
  PROVIDER_CREDENTIALS_KEY: "k",
  FILE_STORAGE_PROVIDER: "s3",
  FILE_STORAGE_S3_BUCKET: "uploads",
} as NodeJS.ProcessEnv;

describe("checkEnv", () => {
  it("passes a complete production web setup", () => {
    expect(checkEnv(base, "web")).toEqual({ missing: [], problems: [] });
  });

  it("treats NODE_ENV=prod like production", () => {
    const result = checkEnv({ NODE_ENV: "prod" } as NodeJS.ProcessEnv, "web");
    expect(result.missing).toContain("BETTER_AUTH_SECRET");
    expect(checkEnv({ NODE_ENV: "dev" } as NodeJS.ProcessEnv, "web").missing).not.toContain("BETTER_AUTH_SECRET");
  });

  it("names every missing setting at once", () => {
    const result = checkEnv({ NODE_ENV: "production", FILE_STORAGE_PROVIDER: "s3" } as NodeJS.ProcessEnv, "web");
    expect(result.missing).toEqual([
      "DATABASE_URL",
      "BETTER_AUTH_SECRET",
      "BETTER_AUTH_URL",
      "PROVIDER_CREDENTIALS_KEY",
      "FILE_STORAGE_S3_BUCKET",
    ]);
  });

  it("asks a worker only for what it uses", () => {
    const { BETTER_AUTH_SECRET: _s, BETTER_AUTH_URL: _u, ...worker } = base;
    expect(checkEnv(worker, "worker")).toEqual({ missing: [], problems: [] });
  });

  it("refuses local-disk uploads when web and worker run apart", () => {
    const local = { ...base, FILE_STORAGE_PROVIDER: "local" };
    expect(checkEnv(local, "worker").problems).toHaveLength(1);
    expect(checkEnv(local, "web").problems).toHaveLength(1);
    // One process, or no uploads at all: fine.
    expect(checkEnv(local, "all").problems).toEqual([]);
    expect(checkEnv(local, "migrate").problems).toEqual([]);
  });

  it("allows development without production secrets", () => {
    expect(checkEnv({ DATABASE_URL: "mongodb://localhost/x" } as NodeJS.ProcessEnv, "all")).toEqual({
      missing: [],
      problems: [],
    });
  });

  it("lets a live Stripe key start only in production, and a sandbox key only elsewhere", () => {
    const stripe = (ENVIRONMENT: string | undefined, STRIPE_SECRET_KEY: string, more = {}) =>
      checkEnv({ ...base, ENVIRONMENT, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: "whsec_x", ...more }, "web");
    const ok = { missing: [], problems: [] };
    expect(stripe("production", "sk_live_x")).toEqual(ok);
    expect(stripe("staging", "sk_test_x")).toEqual(ok);
    expect(stripe("production", "rk_test_x").problems[0]).toContain("is a sandbox key");
    expect(stripe("staging", "sk_live_x").problems[0]).toContain("is a live key");
    expect(stripe(undefined, "sk_live_x").problems[0]).toContain("is a live key");
    expect(stripe("production", "pk_live_x").problems[0]).toContain("must start with");
    expect(stripe("production", "sk_live_x", { STRIPE_WEBHOOK_SECRET: "" }).missing).toEqual(["STRIPE_WEBHOOK_SECRET"]);
    expect(stripe("production", "sk_live_x", { BILLING_MOCK_PAYMENTS: "true" }).problems).toHaveLength(1);
  });

  it("flags wrong values", () => {
    const result = checkEnv({ ...base, INFERENCE_MODE: "fake", ROLE: "both", LLM_OVERRIDE_URL: "http://x" }, "worker");
    expect(result.problems).toHaveLength(3);
  });

  it("allows LLM_OVERRIDE_URL in the dev and test stacks only", () => {
    const override = { ...base, LLM_OVERRIDE_URL: "http://100.64.0.1:11434/v1" };
    expect(checkEnv({ ...override, ENVIRONMENT: "dev" }, "worker").problems).toEqual([]);
    expect(checkEnv({ ...override, ENVIRONMENT: "test" }, "web").problems).toEqual([]);
    for (const environment of ["staging", "production", undefined]) {
      expect(checkEnv({ ...override, ENVIRONMENT: environment }, "worker").problems).toEqual([
        "LLM_OVERRIDE_URL is for development and the dev and test environments only; unset it.",
      ]);
    }
  });

  it("needs the superadmin login to migrate a deployed environment", () => {
    expect(checkEnv({ ...base, ENVIRONMENT: "staging" }, "migrate").missing).toEqual([
      "SUPERADMIN_EMAIL",
      "SUPERADMIN_PASSWORD",
    ]);
    expect(checkEnv({ ...base, ENVIRONMENT: "stage" }, "migrate").missing).toEqual([
      "SUPERADMIN_EMAIL",
      "SUPERADMIN_PASSWORD",
    ]);
    expect(checkEnv(base, "migrate").missing).toEqual([]);
  });
});

describe("databaseTargetProblems", () => {
  const atlas = "mongodb+srv://u:p@cluster0.abc.mongodb.net/wisestack_staging?retryWrites=true";

  it("accepts the environment's own Atlas database", () => {
    expect(databaseTargetProblems({ ENVIRONMENT: "staging", DATABASE_URL: atlas } as NodeJS.ProcessEnv)).toEqual([]);
    expect(databaseTargetProblems({ ENVIRONMENT: "stage", DATABASE_URL: atlas } as NodeJS.ProcessEnv)).toEqual([]);
  });

  it("refuses production settings pointed at the staging database", () => {
    const problems = databaseTargetProblems({ ENVIRONMENT: "production", DATABASE_URL: atlas } as NodeJS.ProcessEnv);
    expect(problems.join(" ")).toContain("wisestack_production");
    expect(
      databaseTargetProblems({ ENVIRONMENT: "prod", DATABASE_URL: atlas } as NodeJS.ProcessEnv).join(" "),
    ).toContain("wisestack_production");
  });

  it("refuses a non-Atlas URL unless DB_MODE says so", () => {
    const env = { ENVIRONMENT: "staging", DATABASE_URL: "mongodb://mongo:27017/wisestack_staging" } as NodeJS.ProcessEnv;
    expect(databaseTargetProblems(env)).toHaveLength(1);
    expect(databaseTargetProblems({ ...env, DB_MODE: "container" })).toEqual([]);
  });

  it("checks nothing outside a deployed environment", () => {
    expect(databaseTargetProblems({ DATABASE_URL: "mongodb://localhost/anything" } as NodeJS.ProcessEnv)).toEqual([]);
    expect(databaseTargetProblems({ ENVIRONMENT: "test", DATABASE_URL: "mongodb://localhost/x" } as NodeJS.ProcessEnv)).toEqual([]);
  });
});
