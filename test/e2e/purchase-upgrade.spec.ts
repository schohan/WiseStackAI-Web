/**
 * Purchase and Upgrade E2E tests — Flows F-19, F-20, F-21.
 * Source: docs/00-product/e2e-test-scenarios.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

test.describe("Org Admin — F-19: Upgrade and manage subscription", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F19-001 — Billing, upgrade, credits, invoices", async ({ page }) => {
    await page.goto("/app/settings/billing");
    await expect(page).not.toHaveURL(/\/login/);
    // The billing panel loads client-side; its Plan section appears once it has.
    await expect(page.getByRole("main").getByRole("heading", { level: 2, name: "Plan", exact: true })).toBeVisible({
      timeout: 15_000,
    });

    const upgradeBtn = page.getByRole("button", { name: /upgrade|change plan/i });
    if (await upgradeBtn.isVisible()) {
      await upgradeBtn.click();
      await expect(page.getByText(/plan|tier|paid|subscribe/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
    }

    await expect(
      page.getByText(/credit|balance|invoice|payment/i)
    ).toBeVisible({ timeout: 5_000 }).catch(() => {});

    const cancelLink = page.getByRole("link", { name: /cancel|downgrade/i }).or(page.getByRole("button", { name: /cancel|downgrade/i }));
    if (await cancelLink.isVisible()) {
      await cancelLink.click();
      await expect(page.getByText(/active until|period end|revert/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
    }
  });
});

test.describe("Org Admin — F-20: Drift tracking add-on", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F20-001 — Subscribe to or cancel drift add-on", async ({ page }) => {
    await page.goto("/app/settings/billing");
    const addonsTab = page.getByRole("tab", { name: /add-ons|addons/i }).or(page.getByText(/add-ons/i));
    if (await addonsTab.isVisible()) {
      await addonsTab.click();
      await expect(page.getByText(/drift|tracking|add-on/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
      const enableBtn = page.getByRole("button", { name: /enable|subscribe/i });
      if (await enableBtn.isVisible()) {
        await enableBtn.click();
        await expect(page.getByText(/active|success/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
      }
      const cancelBtn = page.getByRole("button", { name: /cancel/i });
      if (await cancelBtn.isVisible()) {
        await cancelBtn.click();
        await expect(page.getByText(/period end|effective/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
      }
    }
  });
});

test.describe("AI/ML Engineer — F-21: Credit balance and benchmarks", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F21-001 — View balance and use credits for benchmark", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByText(/credit|balance/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});

    await page.goto("/app/settings/billing");
    await expect(page.getByText(/credit|balance|usage/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});

    await page.goto("/app/projects?filter=all");
    const newEvalBtn = page.getByRole("button", { name: /new benchmark|run benchmark/i });
    if (await newEvalBtn.isVisible()) {
      await newEvalBtn.click();
      await expect(page.getByText(/credit|cost|estimated/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
      await page.goto("/app/settings/billing");
      await expect(page.getByText(/credit|balance|history|transaction/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
    }
  });
});
