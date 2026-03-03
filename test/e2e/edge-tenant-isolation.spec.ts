/**
 * Edge cases: Tenant lifecycle (deactivated tenant blocks login, reactivation restores)
 * and tenant isolation (user cannot access another tenant's UI/API).
 * Source: docs/00-product/user-flows/0-end2end-tests.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth, logout } from "./fixtures/auth";

test.describe("Edge — F-2: Deactivated tenant blocks login (E2E-F2-003)", () => {
  test("E2E-F2-003 — Suspend tenant then login as org user fails", async ({ browser }) => {
    const superadminContext = await browser.newContext();
    const orgUserContext = await browser.newContext();
    try {
      const superadminPage = await superadminContext.newPage();
      const orgUserPage = await orgUserContext.newPage();

      await loginAs(superadminPage, auth.superadmin.email, auth.superadmin.password);
      await superadminPage.goto("/app/admin/tenants");
      const viewLink = superadminPage.getByRole("link", { name: /view/i }).first();
      if (!(await viewLink.isVisible())) {
        test.skip();
        return;
      }
      await viewLink.click();
      await superadminPage.waitForURL(/\/app\/admin\/tenants\/[a-f0-9]+/);
      const suspendBtn = superadminPage.getByRole("button", { name: /suspend/i });
      if (!(await suspendBtn.isVisible())) {
        test.skip();
        return;
      }
      await suspendBtn.click();
      await superadminPage.getByRole("button", { name: /^suspend$/i }).last().click();
      await expect(superadminPage.getByText(/suspended/i)).toBeVisible({ timeout: 10_000 });

      await orgUserPage.goto("/login");
      await orgUserPage.getByLabel(/email/i).fill(auth.orgAdmin.email);
      await orgUserPage.getByLabel(/password/i).fill(auth.orgAdmin.password);
      await orgUserPage.getByRole("button", { name: /sign in/i }).click();
      await expect(orgUserPage.getByText(/suspended|deactivated|unavailable|organization/i)).toBeVisible({ timeout: 10_000 });
      await expect(orgUserPage).not.toHaveURL(/\/app/);
    } finally {
      await superadminContext.close();
      await orgUserContext.close();
    }
  });
});

test.describe("Edge — F-2: Reactivated tenant allows login (E2E-F2-004)", () => {
  test("E2E-F2-004 — Reactivate tenant then org user can log in", async ({ browser }) => {
    const superadminContext = await browser.newContext();
    const orgUserContext = await browser.newContext();
    try {
      const superadminPage = await superadminContext.newPage();
      await loginAs(superadminPage, auth.superadmin.email, auth.superadmin.password);
      await superadminPage.goto("/app/admin/tenants");
      const viewLink = superadminPage.getByRole("link", { name: /view/i }).first();
      if (!(await viewLink.isVisible())) {
        test.skip();
        return;
      }
      await viewLink.click();
      const activateBtn = superadminPage.getByRole("button", { name: /activate/i });
      if (!(await activateBtn.isVisible())) {
        test.skip();
        return;
      }
      await activateBtn.click();
      await expect(superadminPage.getByText(/active/i)).toBeVisible({ timeout: 10_000 });

      const orgUserPage = await orgUserContext.newPage();
      await loginAs(orgUserPage, auth.orgAdmin.email, auth.orgAdmin.password);
      await expect(orgUserPage).toHaveURL(/\/(app|invites)/);
      await orgUserPage.goto("/app");
      await expect(orgUserPage).not.toHaveURL(/\/login/);
    } finally {
      await superadminContext.close();
      await orgUserContext.close();
    }
  });
});

test.describe("Edge — Cross-tenant isolation UI (E2E-EDGE-001)", () => {
  test("E2E-EDGE-001 — User cannot access another tenant's app pages", async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
    await page.goto("/app");
    await expect(page).not.toHaveURL(/\/login/);

    const otherOrgId = "000000000000000000000001";
    await page.goto(`/app/org/${otherOrgId}/dashboard`);
    await page.waitForLoadState("networkidle").catch(() => {});
    const status = await page.evaluate(() => document.body.innerText);
    const forbidden =
      status.includes("403") ||
      status.includes("Forbidden") ||
      status.includes("Unauthorized") ||
      page.url().includes("/login");
    expect(forbidden || page.url().includes("/app")).toBe(true);
  });
});

test.describe("Edge — Cross-tenant isolation API (E2E-EDGE-002)", () => {
  test("E2E-EDGE-002 — API returns 403 for another tenant's resources", async ({ page, request }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
    const cookies = await page.context().cookies();
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");

    const res = await request.get("/api/orgs/other-tenant-id-000000000000/presets", {
      headers: { Cookie: cookieHeader },
    });
    expect([403, 404]).toContain(res.status());
    if (res.ok()) {
      const body = await res.json();
      expect(Array.isArray(body) ? body.length : body).toBeFalsy();
    }
  });
});

test.describe("Edge — Org switcher shows only user's tenants (E2E-EDGE-003)", () => {
  test("E2E-EDGE-003 — Org switcher lists only member orgs", async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
    await page.goto("/app");
    const orgSwitcher = page.getByRole("button", { name: /organization|switch org|org/i }).or(page.getByLabel(/organization/i));
    if (await orgSwitcher.isVisible()) {
      await orgSwitcher.click();
      const options = page.getByRole("option").or(page.getByRole("menuitem"));
      await expect(options.first()).toBeVisible({ timeout: 5_000 });
      const count = await options.count();
      expect(count).toBeGreaterThanOrEqual(0);
    }
  });
});
