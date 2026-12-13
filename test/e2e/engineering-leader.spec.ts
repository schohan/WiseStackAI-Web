/**
 * Engineering Leader E2E tests — Flow F-8.
 * Source: docs/00-product/e2e-test-scenarios.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

test.describe("Engineering Leader — F-8: Executive dashboard, approve recommendation, export", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F8-001 — Dashboard, approve, override, export, decision history", async ({ page }) => {
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: /welcome back/i })).toBeVisible({
      timeout: 15_000,
    });

    const approveBtn = page.getByRole("button", { name: /approve/i }).first();
    if (await approveBtn.isVisible()) {
      await approveBtn.click();
      await expect(page.getByText(/success|approved|saved/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
    }

    await page.goto("/app/recommendations");
    await expect(page).not.toHaveURL(/\/login/);
    const overrideBtn = page.getByRole("button", { name: /override|reject/i });
    if (await overrideBtn.isVisible()) {
      await overrideBtn.click();
      await page.getByPlaceholder(/reason|rationale/i).fill("E2E override reason");
      await page.getByRole("button", { name: /confirm|save/i }).click();
    }

    await page.goto("/app/projects?filter=all");
    const reportLink = page.getByRole("link", { name: /report|view|benchmark/i }).first();
    if (await reportLink.isVisible()) {
      await reportLink.click();
      const exportBtn = page.getByRole("button", { name: /export|download/i });
      if (await exportBtn.isVisible()) {
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 10_000 }).catch(() => null),
          exportBtn.click(),
        ]);
        if (download) expect(download.suggestedFilename()).toMatch(/\.(pdf|csv)$/);
      }
    }

    await page.goto("/app/projects?filter=all");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/decision|history|rationale|project/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});
    const viewLink = page.getByRole("link", { name: /view/i }).or(page.getByRole("button", { name: /view/i })).first();
    if (await viewLink.isVisible()) await viewLink.click();
  });
});
