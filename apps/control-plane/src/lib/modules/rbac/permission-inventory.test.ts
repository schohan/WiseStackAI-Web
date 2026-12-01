import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSION_INVENTORY_PATH, renderPermissionInventory } from "./permission-inventory";

describe("permission and flag inventory", () => {
  it("matches the code; run `pnpm docs:inventory` after changing permissions, roles or flags", () => {
    const committed = readFileSync(resolve(__dirname, "../../../../../..", PERMISSION_INVENTORY_PATH), "utf8");
    expect(committed).toBe(renderPermissionInventory());
  });

  it("lists every permission with the roles that hold it", () => {
    const doc = renderPermissionInventory();
    expect(doc).toMatch(/\| `benchmark\.approve` \|[^\n]*✓/);
    expect(doc).toContain("| `enableDriftMonitoring` |");
  });
});
