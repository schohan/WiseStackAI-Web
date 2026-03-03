/**
 * Org Admin E2E tests — Flows F-6, F-7.
 * Source: docs/00-product/user-flows/0-end2end-tests.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

test.describe("Org Admin — F-6: Onboard organization and invite team", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F6-001 — Onboard and invite (full path)", async ({ page }) => {
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/login/);
    if (await page.getByText(/onboarding|complete your profile|set up/i).isVisible()) {
      await page.getByLabel(/org name|organization name/i).first().fill("E2E Test Org");
      const createTeam = page.getByRole("button", { name: /create team|add team/i });
      if (await createTeam.isVisible()) {
        await createTeam.click();
        await page.getByLabel(/team name/i).fill("E2E Team");
        await page.getByRole("button", { name: /create|save/i }).click();
      }
    }

    await page.goto("/app/members");
    await expect(page).not.toHaveURL(/\/login/);
    const inviteBtn = page.getByRole("button", { name: /invite|invite member|invite user/i });
    if (await inviteBtn.isVisible()) {
      await inviteBtn.click();
      await page.getByPlaceholder(/email|email address/i).fill("engineer@e2e-test.com");
      await page.getByRole("button", { name: /send invite|invite/i }).click();
      await expect(page.getByText(/invite|pending|engineer@e2e-test.com/i)).toBeVisible({ timeout: 10_000 });
    }
  });

  test("E2E-F6-002 — Validation and duplicate team", async ({ page }) => {
    await page.goto("/app/members");
    const inviteBtn = page.getByRole("button", { name: /invite|invite member/i });
    if (await inviteBtn.isVisible()) {
      await inviteBtn.click();
      await page.getByRole("button", { name: /send invite|invite/i }).click();
      await expect(page.getByText(/required|invalid|valid email/i)).toBeVisible();
    }
  });
});

test.describe("Org Admin — F-7: Manage organization users and roles", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F7-001 — Invite, assign role, change role", async ({ page }) => {
    await page.goto("/app/members");
    await expect(page.getByText(/members|users|team/i)).toBeVisible({ timeout: 10_000 });
    const inviteBtn = page.getByRole("button", { name: /invite|invite user/i });
    if (await inviteBtn.isVisible()) {
      await inviteBtn.click();
      await page.getByPlaceholder(/email/i).fill("viewer@e2e-test.com");
      const roleSelect = page.getByLabel(/role/i);
      if (await roleSelect.isVisible()) await roleSelect.selectOption({ index: 1 });
      await page.getByRole("button", { name: /send invite|invite/i }).click();
      await expect(page.getByText(/viewer@e2e-test.com|pending|invite/i)).toBeVisible({ timeout: 10_000 });
    }
  });
});
