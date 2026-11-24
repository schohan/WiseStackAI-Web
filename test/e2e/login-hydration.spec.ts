import { expect, test } from "@playwright/test";

test.describe("Login without hydration", () => {
  test.use({ javaScriptEnabled: false });

  test("prevents native form submission", async ({ page }) => {
    await page.goto("/login#healthz");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();

    await page.getByLabel("Password", { exact: true }).press("Enter");
    await expect(page).toHaveURL(/\/login#healthz$/);
  });
});

test("enables login after hydration", async ({ page }) => {
  await page.goto("/login#healthz");
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(signIn).toBeEnabled();

  await signIn.click();
  await expect(page.getByRole("alert")).toHaveText("Please enter your email.");
});
