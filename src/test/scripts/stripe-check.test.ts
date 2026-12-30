/** `pnpm stripe:check` makes payments, so it must stop before doing anything unless the key is a sandbox's. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

async function run(env: Record<string, string>): Promise<string> {
  const options = {
    // An address nothing listens on: getting past the refusal would show up as a connection error.
    env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: "/dev/null", DATABASE_URL: "mongodb://127.0.0.1:1/x", ...env },
  };
  const result = promisify(execFile)("node_modules/.bin/tsx", ["scripts/stripe-check.ts"], options);
  return result.then(
    () => "it ran",
    (err: { code: number; stderr: string }) => `${err.code}: ${err.stderr.trim()}`,
  );
}

describe("pnpm stripe:check", () => {
  it.each([
    ["a live key", { STRIPE_SECRET_KEY: "sk_live_x" }, /^1: Refused: STRIPE_SECRET_KEY isn't a sandbox key/],
    ["a restricted live key", { STRIPE_SECRET_KEY: "rk_live_x" }, /^1: Refused/],
    ["something that isn't a key", { STRIPE_SECRET_KEY: "pk_test_x" }, /^1: Refused/],
    ["no key", {}, /^1: Set STRIPE_SECRET_KEY/],
    ["production", { STRIPE_SECRET_KEY: "sk_test_x", ENVIRONMENT: "prod" }, /^1: Refused: ENVIRONMENT is production/],
  ])("refuses %s", async (_name, env, message) => {
    expect(await run(env)).toMatch(message);
  }, 30_000);
});
