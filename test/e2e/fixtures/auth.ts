import type { Page } from "@playwright/test";

/**
 * Credentials for E2E. Uses same env as app when available (SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD from apps/control-plane/.env.e2e),
 * or E2E_* overrides, or defaults (must match seeded users in DB).
 */
export const auth = {
  superadmin: {
    email:
      process.env.E2E_SUPERADMIN_EMAIL ??
      process.env.SUPERADMIN_EMAIL ??
      "superadmin@example.com",
    password:
      process.env.E2E_SUPERADMIN_PASSWORD ??
      process.env.SUPERADMIN_PASSWORD ??
      "SuperAdmin123!",
  },
  orgAdmin: {
    email: process.env.E2E_ORG_ADMIN_EMAIL ?? "admin@test-org.com",
    password: process.env.E2E_ORG_ADMIN_PASSWORD ?? "OrgAdmin123!",
  },
};

/**
 * Log in via the login page (email/password). Redirects to /app or callbackURL.
 */
export async function loginAs(
  page: Page,
  email: string,
  password: string,
  options?: { callbackURL?: string }
): Promise<void> {
  await page.goto("/login" + (options?.callbackURL ? `?redirect=${encodeURIComponent(options.callbackURL)}` : ""));
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/(app|invites)/, { timeout: 20_000 });
}

/**
 * Log out via POST to sign-out. Call after navigating to a page that has the session.
 */
export async function logout(page: Page): Promise<void> {
  await page.evaluate(() => {
    return fetch("/api/auth/sign-out", { method: "POST", credentials: "include" });
  }).catch(() => {});
  await page.goto("/login");
}
