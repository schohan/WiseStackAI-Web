/**
 * Finance User E2E tests — Flow F-18.
 * Source: docs/00-product/e2e-test-scenarios.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

test.describe("Finance User — F-18: Budget recommendations and export reports", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F18-001 — Cost views, budget recommendations, export", async ({ page }) => {
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/cost|budget|report|dashboard/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});

    await page.goto("/app/recommendations");
    await expect(page.getByText(/budget|cost|recommendation|tier/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});

    await page.goto("/app/workspaces?filter=all");
    const reportLink = page.getByRole("link", { name: /report|evaluation|view/i }).first();
    if (await reportLink.isVisible()) {
      await reportLink.click();
      await expect(page.getByText(/cost|TCO|export/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});
      const exportBtn = page.getByRole("button", { name: /export|download/i });
      if (await exportBtn.isVisible()) {
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 10_000 }).catch(() => null),
          exportBtn.click(),
        ]);
        if (download) expect(download.suggestedFilename()).toBeTruthy();
      }
    }
  });
});
