import { expect, test, type Locator } from "@playwright/test";
import { auth, loginAs } from "./fixtures/auth";

async function expectOnScreen(locator: Locator) {
  await expect(locator).toBeVisible();
  const { left, right, width } = await locator.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { left: bounds.left, right: bounds.right, width: window.innerWidth };
  });
  expect(left).toBeGreaterThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(width);
}

test("the mobile header keeps workspace context visible and groups account actions", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await loginAs(page, auth.superadmin.email, auth.superadmin.password);

  const header = page.getByRole("banner");
  const account = header.getByLabel("Account menu", { exact: true });
  const profile = header.getByRole("link", { name: "Profile settings" });
  const assume = header.getByRole("button", { name: "Assume organization" });
  const clear = header.getByRole("button", { name: "Clear", exact: true });
  const viewingAs = header.locator('[title^="Viewing as "]');

  await expect(page.getByLabel("Account menu", { exact: true })).toHaveCount(1);
  await expect(assume).toBeHidden();
  await account.press("Enter");
  await page.keyboard.press("Tab");
  await expect(profile).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(account).toBeFocused();
  await expect(profile).toBeHidden();

  await account.click();
  await expect(async () => {
    if ((await assume.getAttribute("aria-expanded")) === "false") await assume.click();
    await expect(assume).toHaveAttribute("aria-expanded", "true", { timeout: 1_000 });
  }).toPass();
  await header.locator("#assume-org-options").getByRole("button").first().click();
  await expect(viewingAs).toBeVisible();
  await expectOnScreen(clear);
  await expectOnScreen(header.getByRole("combobox", { name: "Active team" }));

  await account.click();
  const billing = header.getByRole("link", { name: /Billing & credits/ });
  await expectOnScreen(billing);
  const bell = header.getByRole("button", { name: /^Notifications/ });
  await bell.click();
  await expectOnScreen(header.getByRole("region", { name: "Notifications" }));
  await expect(billing).toBeHidden();

  await account.click();
  await billing.click();
  await expect(page).toHaveURL(/\/app\/settings\/billing\/?$/);
  await expect(async () => {
    if (await clear.isVisible()) await clear.click();
    await expect(viewingAs).toBeHidden({ timeout: 1_000 });
  }).toPass();
});

test("the help icon explains the current screen in a panel on the right", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await loginAs(page, auth.superadmin.email, auth.superadmin.password, { callbackURL: "/app/admin/tenants" });
  await page.goto("/app/admin/tenants");

  const icon = page.getByRole("banner").getByRole("button", { name: "Help for this screen" });
  await expectOnScreen(icon);
  const panel = page.getByRole("dialog", { name: "Tenants" });
  await expect(async () => {
    if (!(await panel.isVisible())) await icon.click();
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(panel).toContainText("Org Admin email");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(icon).toBeFocused();
});
