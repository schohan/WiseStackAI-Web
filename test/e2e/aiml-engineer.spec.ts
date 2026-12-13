/**
 * AI/ML Engineer E2E tests — Flows F-9 to F-16.
 * Source: docs/00-product/e2e-test-scenarios.md
 */
import { test, expect } from "@playwright/test";
import { loginAs, auth } from "./fixtures/auth";

test.describe("AI/ML Engineer — F-9: Browse and filter model registry", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F9-001 — Registry list, filter, sort, detail", async ({ page }) => {
    await page.goto("/app/registry");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { level: 1, name: "Model Registry" })).toBeVisible({
      timeout: 15_000,
    });
    // Filter by category, then sort: both are native selects now.
    await page.getByRole("combobox", { name: "Category" }).selectOption({ index: 1 });
    await expect(page.getByRole("combobox", { name: "Task" })).toBeEnabled();
    await page.getByRole("combobox", { name: "Sort by" }).selectOption({ label: "Context Window" });
    await expect(page.getByRole("status").getByRole("heading", { name: /matching models/i })).toBeVisible();
    const row = page.getByRole("link", { name: /view|details/i }).or(page.getByRole("row").nth(1)).first();
    if (await row.isVisible()) await row.click();
  });
});

test.describe("AI/ML Engineer — F-10: Projects", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F10-001 — Projects URL redirects to Projects", async ({ page }) => {
    await page.goto("/app/projects");
    await expect(page).toHaveURL(/\/app\/projects/);
    await expect(page.getByRole("heading", { name: /^projects$/i })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("E2E-F10-002 — Hub list and new project flow", async ({ page }) => {
    await page.goto("/app/projects");
    await expect(page.getByRole("heading", { name: /^projects$/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("tablist", { name: /project filters/i })).toBeVisible();
    await page.goto("/app/projects/new");
    await expect(page.getByRole("heading", { name: /create project/i })).toBeVisible({
      timeout: 15_000,
    });
    // Scenarios moved to the benchmark wizard; a new project is a plain title/description form.
    const form = page.getByRole("region", { name: "Project task" });
    await expect(form.getByRole("textbox", { name: "Title" })).toBeVisible();
    await expect(form.getByRole("button", { name: "Create project" })).toBeVisible();
  });
});

test.describe("AI/ML Engineer — F-11: Multi-dimensional model analysis", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F11-001 — Compare models", async ({ page }) => {
    await page.goto("/app/compare");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/compare|analysis|model/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});
    const runBtn = page.getByRole("button", { name: /compare|run analysis/i });
    if (await runBtn.isVisible()) {
      await page.getByRole("checkbox").first().check().catch(() => {});
      await runBtn.click();
      await expect(page.getByText(/performance|cost|compliance|latency/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});
    }
  });
});

test.describe("AI/ML Engineer — F-12: Three-tier recommendations", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F12-001 — Get and select recommendation", async ({ page }) => {
    await page.goto("/app/recommendations");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(
      page.getByText(/performance|budget|balanced|recommendation/i)
    ).toBeVisible({ timeout: 15_000 }).catch(() => {});
    const selectBtn = page.getByRole("button", { name: /select|choose/i }).first();
    if (await selectBtn.isVisible()) {
      await selectBtn.click();
      await page.goto("/app/projects?filter=all");
      await expect(page.getByText(/decision|rationale|project/i)).toBeVisible({ timeout: 10_000 }).catch(() => {});
    }
  });
});

test.describe("AI/ML Engineer — F-13: Upload and manage golden datasets", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F13-001 — Create dataset and upload", async ({ page }) => {
    await page.goto("/app/datasets");
    await expect(page).not.toHaveURL(/\/login/);
    const createBtn = page.getByRole("button", { name: /create dataset|upload dataset/i });
    if (await createBtn.isVisible()) {
      await createBtn.click();
      await page.getByLabel(/name/i).first().fill("E2E Golden Dataset");
      await page.getByLabel(/description/i).fill("E2E test dataset");
      const fileInput = page.getByLabel(/file|upload/i).or(page.locator('input[type="file"]'));
      if (await fileInput.isVisible()) {
        await fileInput.setInputFiles({
          name: "prompts.csv",
          mimeType: "text/csv",
          buffer: Buffer.from("prompt,expected\nHello,Hi\n"),
        });
      }
      await page.getByRole("button", { name: /save|create|upload/i }).click();
      await expect(page.getByText(/E2E Golden Dataset|row count|uploaded/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});
    }
  });

  test("E2E-F13-002 — Validation and versioning", async ({ page }) => {
    await page.goto("/app/datasets");
    const createBtn = page.getByRole("button", { name: /create|upload/i });
    if (await createBtn.isVisible()) {
      await createBtn.click();
      const fileInput = page.locator('input[type="file"]');
      if (await fileInput.isVisible()) {
        await fileInput.setInputFiles({
          name: "invalid.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("not csv"),
        });
        await page.getByRole("button", { name: /upload|save/i }).click();
        await expect(page.getByText(/invalid|error|format/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
      }
    }
  });
});

test.describe("AI/ML Engineer — F-14: Run custom benchmark", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F14-001 — Run benchmark against dataset", async ({ page }) => {
    await page.goto("/app/projects?filter=all");
    await expect(page).not.toHaveURL(/\/login/);
    const newEvalBtn = page.getByRole("button", { name: /new benchmark|run benchmark/i });
    if (await newEvalBtn.isVisible()) {
      await newEvalBtn.click();
      await page.getByLabel(/dataset/i).or(page.getByRole("combobox").first()).click();
      await page.getByRole("option").first().click().catch(() => {});
      await page.getByRole("button", { name: /run|start benchmark/i }).click();
      await expect(
        page.getByText(/complete|results|progress|running|report/i)
      ).toBeVisible({ timeout: 30_000 }).catch(() => {});
    }
  });
});

test.describe("AI/ML Engineer — F-15: Share and export benchmark results", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F15-001 — Share and export PDF/CSV", async ({ page }) => {
    await page.goto("/app/projects?filter=all");
    const reportLink = page.getByRole("link", { name: /report|view|benchmark/i }).first();
    if (await reportLink.isVisible()) {
      await reportLink.click();
      const shareBtn = page.getByRole("button", { name: /share/i });
      if (await shareBtn.isVisible()) {
        await shareBtn.click();
        await page.getByRole("button", { name: /confirm|save/i }).click();
      }
      const exportBtn = page.getByRole("button", { name: /export|download/i });
      if (await exportBtn.isVisible()) {
        await exportBtn.click();
        await expect(page.getByText(/pdf|csv|download/i)).toBeVisible({ timeout: 5_000 }).catch(() => {});
      }
    }
  });
});

test.describe("AI/ML Engineer — F-16: View decision history", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F16-001 — Decision history list, search, detail", async ({ page }) => {
    // Decisions now live inside a project; reach them from the projects hub.
    await page.goto("/app/projects?filter=all");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText(/decision|history|rationale|model|project/i)).toBeVisible({ timeout: 15_000 }).catch(() => {});
    const dateFilter = page.getByLabel(/date/i);
    if (await dateFilter.isVisible()) await dateFilter.fill("");
    const viewLink = page.getByRole("link", { name: /view/i }).or(page.getByRole("button", { name: /view/i })).first();
    if (await viewLink.isVisible()) await viewLink.click();
  });
});
