/**
 * Superadmin E2E tests — Flows F-1 to F-5.
 * Source: docs/00-product/e2e-test-scenarios.md
 */
import { test, expect, type Page } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

/**
 * Leaves the assumed org so the other tests see the superadmin's own view. The header's Clear
 * button is server-rendered, so a click before the switcher hydrates does nothing: retry it.
 */
async function clearAssumedOrg(page: Page, orgName: string): Promise<void> {
  const banner = page.getByTitle(`Viewing as ${orgName}`);
  await expect(async () => {
    if ((await banner.count()) > 0) await page.getByRole("button", { name: "Clear" }).click({ timeout: 2_000 });
    await expect(banner).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
}

test.describe("Superadmin — F-1: Provision new customer organization", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.superadmin.email, auth.superadmin.password);
  });

  test("E2E-F1-001 — Provision new organization (happy path)", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("heading", { name: "Tenants" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: /create new tenant/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator("#create-name")).toBeVisible();

    const slug = `e2e-${Date.now()}`;
    const orgName = `E2E Test Org ${Date.now()}`;
    await page.locator("#create-name").fill(orgName);
    await page.locator("#create-slug").fill(slug);
    await page.locator("#create-plan").selectOption("free");
    await page.locator("#create-email").fill("admin@e2e-test.com");

    await page.getByRole("button", { name: /^create tenant$/i }).click();

    await expect(page).toHaveURL(/\/app\/admin\/tenants\/[a-f0-9]+/, { timeout: 15_000 });
    const title = page.getByRole("heading", { level: 1, name: orgName });
    await expect(title).toBeVisible({ timeout: 10_000 });
    // The status badge sits beside the tenant's name.
    await expect(title.locator("..").getByText(/^(active|suspended)$/i)).toBeVisible();
  });

  test("E2E-F1-002 — Provision new organization — validation errors", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /create new tenant/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator("#create-name")).toBeVisible();

    await page.getByRole("button", { name: /^create tenant$/i }).click();
    await expect(page.getByText(/Name is required\.?/i)).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

test.describe("Superadmin — F-2: Manage tenant from detail page", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.superadmin.email, auth.superadmin.password);
  });

  test("E2E-F2-001 — View and edit tenant", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });
    if (await page.getByText("No tenants found.").isVisible()) {
      test.skip();
      return;
    }
    const viewLink = page.getByRole("link", { name: "View" }).first();
    await viewLink.click();
    await expect(page).toHaveURL(/\/app\/admin\/tenants\/[a-f0-9]+/);
    await expect(page.getByRole("main").getByRole("term").filter({ hasText: /^Slug$/ })).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.locator("#edit-name")).toBeVisible();
    await page.locator("#edit-name").fill("Updated Tenant Name");
    await page.getByRole("button", { name: /^Save$/i }).click();
    await expect(page.getByText("Updated Tenant Name")).toBeVisible({ timeout: 10_000 });
  });

  test("E2E-F2-002 — Activate / suspend / add credits", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });
    if (await page.getByText("No tenants found.").isVisible()) {
      test.skip();
      return;
    }
    await page.getByRole("link", { name: "View" }).first().click();
    await expect(page).toHaveURL(/\/app\/admin\/tenants\/[a-f0-9]+/);

    const suspendBtn = page.getByRole("button", { name: "Suspend" });
    if (await suspendBtn.isVisible()) {
      await suspendBtn.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("button", { name: "Suspend" }).last().click();
      await expect(page.getByText("suspended")).toBeVisible({ timeout: 10_000 });

      await page.getByRole("button", { name: "Activate" }).click();
      await expect(page.getByText("active")).toBeVisible({ timeout: 10_000 });
    }

    const addCreditsLink = page.getByRole("button", { name: "Add credits" });
    if (await addCreditsLink.isVisible()) {
      await addCreditsLink.click();
      await expect(page.locator("#credits-amount")).toBeVisible();
      await page.locator("#credits-amount").fill("50");
      await page.getByRole("button", { name: "Add credits" }).last().click();
      await expect(page.getByRole("dialog")).not.toBeVisible();
    }
  });

  // The tenant page once posted { organizationId } to /api/superadmin/assume-org, which reads
  // orgId, so this button always answered "Could not assume this organization".
  test("E2E-F2-003 — Assume the organization from its tenant page", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });
    if (await page.getByText("No tenants found.").isVisible()) {
      test.skip();
      return;
    }
    await page.getByRole("link", { name: "View" }).first().click();
    await expect(page).toHaveURL(/\/app\/admin\/tenants\/[a-f0-9]+/);
    const orgName = (await page.getByRole("main").getByRole("heading", { level: 1 }).innerText()).trim();

    // The header has its own "Assume organization" switcher; use the tenant page's button.
    await page.getByRole("main").getByRole("button", { name: "Assume organization" }).click();

    await expect(page).toHaveURL(/\/app\/?$/, { timeout: 15_000 });
    await expect(page.getByTitle(`Viewing as ${orgName}`)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Could not assume this organization")).toHaveCount(0);

    await clearAssumedOrg(page, orgName);
  });
});

test.describe("Superadmin — F-2: Assume an organization from the tenants list", () => {
  test("E2E-F2-004 — Each row has Assume, and it opens the app as that organization", async ({ page }) => {
    await loginAs(page, auth.superadmin.email, auth.superadmin.password);
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });
    if (await page.getByText("No tenants found.").isVisible()) {
      test.skip();
      return;
    }
    const firstRow = page.locator("tbody tr").first();
    const orgName = (await firstRow.locator("td").first().innerText()).trim();
    // One per row; the header's own "Assume organization" switcher is outside the table.
    await expect(page.locator("tbody").getByRole("button", { name: /^Assume / })).toHaveCount(
      await page.locator("tbody tr").count(),
    );

    await firstRow.getByRole("button", { name: `Assume ${orgName}` }).click();

    await expect(page).toHaveURL(/\/app\/?$/, { timeout: 15_000 });
    await expect(page.getByTitle(`Viewing as ${orgName}`)).toBeVisible({ timeout: 10_000 });

    await clearAssumedOrg(page, orgName);
  });

  test("E2E-F2-005 — An org admin gets no tenants list and no Assume action", async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
    await page.goto("/app/admin/tenants");

    await expect(page).toHaveURL(/\/app\/?$/, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: /^Assume / })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Assume organization" })).toHaveCount(0);
  });
});

test.describe("Superadmin — F-3: Manage global model registry", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.superadmin.email, auth.superadmin.password);
  });

  test("E2E-F3-001 — Model registry (admin) — navigate if available", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    // The sidebar has the org's Model Registry (/app/registry) and the admin one; this flow is the admin one.
    const registryLink = page
      .getByRole("navigation", { name: "Application" })
      .getByRole("link", { name: "Model Registry", exact: true })
      .and(page.locator('[href="/app/admin/registry"]'));
    if (await registryLink.isVisible()) {
      await registryLink.click();
      await expect(page).toHaveURL(/\/app\/admin\/registry/);
    } else {
      test.skip();
    }
  });
});

test.describe("Superadmin — F-4: Monitor platform health", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.superadmin.email, auth.superadmin.password);
  });

  test("E2E-F4-001 — Health dashboard or API", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    const healthLink = page.getByRole("link", { name: /health|system health/i });
    if (await healthLink.isVisible()) {
      await healthLink.click();
      await expect(page).not.toHaveURL(/\/login/);
      return;
    }
    const res = await page.evaluate(async () => {
      const r = await fetch("/api/admin/health", { credentials: "include" });
      return { ok: r.ok, status: r.status };
    });
    expect(res.ok).toBe(true);
  });
});

test.describe("Superadmin — F-5: Manage billing and subscriptions", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.superadmin.email, auth.superadmin.password);
  });

  test("E2E-F5-001 — Billing view and tier change", async ({ page }) => {
    await page.goto("/app/admin/tenants");
    await expect(page.getByRole("button", { name: /create new tenant/i })).toBeVisible({ timeout: 15_000 });
    if (await page.getByText("No tenants found.").isVisible()) {
      test.skip();
      return;
    }
    await page.getByRole("link", { name: "View" }).first().click();
    await expect(page).toHaveURL(/\/app\/admin\/tenants\/[a-f0-9]+/);
    await expect(page.getByRole("main").getByRole("tab", { name: "Billing" })).toBeVisible({ timeout: 10_000 });
    const editBtn = page.getByRole("button", { name: "Edit", exact: true });
    if (await editBtn.isVisible()) {
      await editBtn.click();
      // "team" was renamed "starter".
      await page.locator("#edit-plan").selectOption("starter");
      await page.getByRole("button", { name: /^Save$/i }).click();
      // The plan badge sits beside the tenant's name.
      const header = page.getByRole("main").getByRole("heading", { level: 1 }).locator("..");
      await expect(header.getByText("Starter", { exact: true })).toBeVisible({ timeout: 10_000 });
    }
  });
});
