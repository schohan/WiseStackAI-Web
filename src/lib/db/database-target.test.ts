import { describe, expect, it } from "vitest";
import { assertDatabaseTarget } from "./database-target";

describe("assertDatabaseTarget (pnpm db:migrate, pnpm db:seed)", () => {
  it("stops a production run aimed at another environment's database", () => {
    const env = {
      ENVIRONMENT: "production",
      DB_MODE: "host",
      DATABASE_URL: "mongodb://127.0.0.1:27017/wisestack_staging",
    } as NodeJS.ProcessEnv;
    expect(() => assertDatabaseTarget(env, "run-migrations")).toThrow(/\[run-migrations\].*wisestack_production/);
  });

  it("lets the right database through, and leaves dev and test unchecked", () => {
    const staging = {
      ENVIRONMENT: "staging",
      DB_MODE: "host",
      DATABASE_URL: "mongodb://127.0.0.1:27017/wisestack_staging",
    } as NodeJS.ProcessEnv;
    expect(() => assertDatabaseTarget(staging, "run-seeds")).not.toThrow();
    const dev = { ENVIRONMENT: "dev", DATABASE_URL: "mongodb://127.0.0.1:27017/wisestackai" } as NodeJS.ProcessEnv;
    expect(() => assertDatabaseTarget(dev, "run-seeds")).not.toThrow();
  });
});
