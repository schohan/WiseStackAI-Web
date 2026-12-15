import { PERMISSION_DEFINITIONS, ROLE_DEFINITIONS } from "./rbac.schema";
import {
  CUSTOMER_PLANS,
} from "../../features/billing/workflows/accounts/plan-config";
import { DEFAULT_FEATURE_FLAGS, featureFlagCatalog } from "../system-config/system-config.schema";

export const PERMISSION_INVENTORY_PATH = "docs/03-modules/rbac/permission-and-flag-inventory.md";

/**
 * One inventory of every permission (and the roles holding it) and every feature flag (with its
 * kind and plan defaults), rendered from the code. Regenerate with `pnpm docs:inventory`; a unit
 * test fails when the committed file is out of date.
 */
export function renderPermissionInventory(): string {
  const roles = ROLE_DEFINITIONS.map((role) => role.name);
  const lines: string[] = [
    "# Permission and feature flag inventory",
    "",
    "Generated from `rbac.schema.ts` and `system-config.schema.ts` by `pnpm docs:inventory`. Do not edit by hand.",
    "",
    "## Permissions",
    "",
    `| Permission | Description | ${roles.join(" | ")} |`,
    `| --- | --- | ${roles.map(() => "---").join(" | ")} |`,
  ];
  for (const permission of PERMISSION_DEFINITIONS) {
    const held = ROLE_DEFINITIONS.map((role) => ((role.permissions as readonly string[]).includes(permission.key) ? "✓" : ""));
    lines.push(`| \`${permission.key}\` | ${permission.description} | ${held.join(" | ")} |`);
  }
  lines.push(
    "",
    "Roles live in the database. `pnpm db:seed` syncs every role's permissions from `rbac.schema.ts` on each run, so a new permission needs no seed of its own.",
    "",
    "## Feature flags",
    "",
    "Release flags are canaries: off for every plan until a superadmin opens them to selected organisations or all. Plan flags follow the organisation's plan.",
    "",
    `| Flag | Label | Kind | ${CUSTOMER_PLANS.join(" | ")} |`,
    `| --- | --- | --- | ${CUSTOMER_PLANS.map(() => "---").join(" | ")} |`,
  );
  for (const flag of featureFlagCatalog()) {
    const defaults = CUSTOMER_PLANS.map((plan) => (DEFAULT_FEATURE_FLAGS[plan][flag.key] ? "on" : "off"));
    lines.push(`| \`${flag.key}\` | ${flag.label} | ${flag.kind} | ${defaults.join(" | ")} |`);
  }
  return `${lines.join("\n")}\n`;
}
