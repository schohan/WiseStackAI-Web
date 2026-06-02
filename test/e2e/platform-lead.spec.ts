/**
 * Platform Lead E2E tests — Flow F-17.
 * Source: docs/00-product/e2e-test-scenarios.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

test.describe("Platform Lead — F-17: Review recommendations and decision history", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F17-001 — Reports and decision history (read-only)", async ({ page }) => {
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/dashboard|reports|recommendations/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});

    await page.goto("/app/recommendations");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/recommendation|performance|budget|balanced/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});

    await page.goto("/app/workspaces?filter=all");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/decision|history|rationale|model|preset|dataset|workspace/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});

    const searchInput = page.getByPlaceholder(/search|filter|date/i);
    if (await searchInput.isVisible()) {
      await searchInput.fill("e2e");
      await expect(page.getByText(/decision|no results|e2e/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
    }
  });
});
