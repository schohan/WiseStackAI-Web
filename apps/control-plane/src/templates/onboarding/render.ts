import type { WelcomeMembershipItem } from "./types.js";

/**
 * Replaces {{key}} placeholders in a template string with values from data.
 * Nested keys are not supported; use flat keys only.
 */
export function fillPlaceholders(
  template: string,
  data: Record<string, string | undefined>,
): string {
  let out = template;
  for (const [key, value] of Object.entries(data)) {
    const placeholder = new RegExp(`\\{\\{${escapeRegExp(key)}\\}\\}`, "g");
    out = out.replace(placeholder, value ?? "");
  }
  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Renders HTML table rows for the welcome email memberships table.
 * Use the result as the {{membershipsRows}} value in welcome-joined.html.
 */
export function renderWelcomeMembershipsRows(
  memberships: WelcomeMembershipItem[],
): string {
  return memberships
    .map(
      (m) =>
        `<tr><td style="padding: 12px 16px; border-top: 1px solid #e2e8f0;">${escapeHtml(m.organizationName)}</td><td style="padding: 12px 16px; border-top: 1px solid #e2e8f0;">${escapeHtml(m.teamName ?? "—")}</td><td style="padding: 12px 16px; border-top: 1px solid #e2e8f0;">${escapeHtml(m.role)}</td></tr>`,
    )
    .join("");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
