// Regenerates the permission and feature flag inventory from the code.
import { writeFileSync } from "node:fs";
import { PERMISSION_INVENTORY_PATH, renderPermissionInventory } from "../apps/control-plane/src/lib/modules/rbac/permission-inventory";

writeFileSync(PERMISSION_INVENTORY_PATH, renderPermissionInventory());
console.log(`Wrote ${PERMISSION_INVENTORY_PATH}`);
