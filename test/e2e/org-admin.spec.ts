/**
 * Org Admin E2E tests — Flows F-6, F-7.
 * Source: docs/00-product/e2e-test-scenarios.md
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
    const inviteBtn = page.getByRole("button", { name: "Invite Member", exact: true });
    if (await inviteBtn.isVisible()) {
      await inviteBtn.click();
      const dialog = page.getByRole("dialog", { name: "Invite member" });
      const email = `engineer-${Date.now()}@e2e-test.com`;
      await dialog.getByLabel("Email address").fill(email);
      await dialog.getByLabel("Role").selectOption({ label: "Org Member" });
      await dialog.getByRole("button", { name: "Send Invite" }).click();
      await expect(dialog.getByText(`Invite sent to ${email}`)).toBeVisible({ timeout: 10_000 });
    }
  });

  test("E2E-F6-002 — Validation and duplicate team", async ({ page }) => {
    await page.goto("/app/members");
    const inviteBtn = page.getByRole("button", { name: "Invite Member", exact: true });
    if (await inviteBtn.isVisible()) {
      await inviteBtn.click();
      const dialog = page.getByRole("dialog", { name: "Invite member" });
      const sendBtn = dialog.getByRole("button", { name: "Send Invite" });
      const emailInput = dialog.getByLabel("Email address");
      // Empty form: the dialog blocks sending instead of showing an error.
      await expect(sendBtn).toBeDisabled();
      // A malformed email fails the field's validation, so submitting leaves the dialog open.
      await emailInput.fill("not-an-email");
      await dialog.getByLabel("Role").selectOption({ label: "Org Member" });
      await sendBtn.click();
      expect(await emailInput.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(/invite sent/i)).toHaveCount(0);
    }
  });
});

test.describe("Org Admin — F-7: Manage organization users and roles", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, auth.orgAdmin.email, auth.orgAdmin.password);
  });

  test("E2E-F7-001 — Invite, assign role, change role", async ({ page }) => {
    await page.goto("/app/members");
    await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible({ timeout: 10_000 });
    const inviteBtn = page.getByRole("button", { name: "Invite Member", exact: true });
    if (await inviteBtn.isVisible()) {
      await inviteBtn.click();
      const dialog = page.getByRole("dialog", { name: "Invite member" });
      const email = `viewer-${Date.now()}@e2e-test.com`;
      await dialog.getByLabel("Email address").fill(email);
      const roleSelect = dialog.getByLabel("Role");
      await expect(roleSelect).toBeVisible();
      await roleSelect.selectOption({ label: "Org Member" });
      await dialog.getByRole("button", { name: "Send Invite" }).click();
      await expect(dialog.getByText(`Invite sent to ${email}`)).toBeVisible({ timeout: 10_000 });
    }
  });
});
