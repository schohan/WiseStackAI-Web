import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * Release smoke: the app is up, can reach MongoDB, and a seeded member can sign in.
 * Runs in CI against a fresh database seeded with scripts/seed-data/test-users.json.
 */
const fixtures = JSON.parse(readFileSync("scripts/seed-data/test-users.json", "utf8")) as {
  password: string;
  organizations: Array<{ users: Array<{ email: string; role: string }> }>;
};
const member = fixtures.organizations[0].users.find((user) => user.role === "org_admin") ?? fixtures.organizations[0].users[0];

test("health probes answer without a session", async ({ request }) => {
  const live = await request.get("/api/healthz");
  expect(live.status()).toBe(200);
  expect(await live.json()).toEqual({ status: "ok" });
  const ready = await request.get("/api/readyz");
  expect(ready.status()).toBe(200);
  expect(await ready.json()).toEqual({ status: "ready" });
});

test("a seeded member signs in and reaches the dashboard", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(member.email);
  await page.getByLabel("Password", { exact: true }).fill(fixtures.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app(\/|$|\?)/, { timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Projects" }).first()).toBeVisible();
});
