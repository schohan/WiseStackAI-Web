import { describe, it, expect } from "vitest";
import {
  PERMISSION_KEYS,
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
  type PermissionKey,
  type RoleName,
} from "../../../lib/modules/rbac/rbac.schema.js";

// ── Expected values from SYS-3 spec ────────────────────────────────

const EXPECTED_PERMISSION_KEYS: readonly string[] = [
  "org.create", "org.manage", "org.delete", "org.view",
  "team.create", "team.manage", "team.delete", "team.view",
  "member.invite", "member.remove", "member.manage",
  "project.create", "project.read", "project.update", "project.delete",
  "preset.create", "preset.read", "preset.update", "preset.delete",
  "collection.create", "collection.read", "collection.update", "collection.delete",
  "dataset.create", "dataset.read", "dataset.update", "dataset.delete",
  "benchmark.run", "benchmark.read", "benchmark.export", "benchmark.approve",
  "quickCompare.run", "quickCompare.read",
  "model.browse", "model.manage",
  "compliance.configure", "compliance.view",
  "billing.manage", "billing.view",
  "audit.read", "audit.export",
  "system.configure",
  "drift.configure", "drift.view",
  "report.generate", "report.export",
  "apikey.create", "apikey.revoke",
  "webhook.view", "webhook.manage",
  "prompt.read", "prompt.create", "prompt.update", "prompt.delete",
];

const EXPECTED_ROLE_NAMES: readonly RoleName[] = [
  "superadmin", "org_admin", "org_member", "team_admin", "team_member", "viewer",
];

const EXPECTED_ROLE_PERMISSIONS: Record<RoleName, readonly string[]> = {
  superadmin: [...EXPECTED_PERMISSION_KEYS],
  org_admin: [
    "org.manage",
    "team.create",
    "team.view",
    "team.manage",
    "team.delete",
    "member.invite",
    "member.remove",
    "member.manage",
    "billing.manage",
    "billing.view",
    "preset.create",
    "preset.read",
    "preset.update",
    "preset.delete",
    "collection.create",
    "collection.read",
    "collection.update",
    "collection.delete",
    "dataset.create",
    "dataset.read",
    "dataset.update",
    "dataset.delete",
    "benchmark.run",
    "benchmark.read",
    "benchmark.export",
    "benchmark.approve",
    "quickCompare.run",
    "quickCompare.read",
    "compliance.configure",
    "compliance.view",
    "audit.read",
    "audit.export",
    "apikey.create",
    "apikey.revoke",
    "webhook.view",
    "webhook.manage",
    "report.generate",
    "report.export",
    "drift.configure",
    "drift.view",
    "prompt.read",
    "prompt.create",
    "prompt.update",
    "prompt.delete",
  ],
  org_member: [
    "team.create",
    "team.view",
    "project.create",
    "project.read",
    "preset.create",
    "preset.read",
    "preset.update",
    "collection.create",
    "collection.read",
    "collection.update",
    "dataset.create",
    "dataset.read",
    "benchmark.run",
    "benchmark.read",
    "benchmark.export",
    "quickCompare.run",
    "quickCompare.read",
    "model.browse",
    "compliance.view",
    "audit.read",
    "report.generate",
    "report.export",
    "drift.view",
  ],
  team_admin: [
    "project.create", "project.update", "project.delete",
    "member.invite", "preset.create", "preset.read", "preset.update",
    "collection.create", "collection.read", "collection.update", "collection.delete",
    "dataset.create", "dataset.read", "dataset.update", "dataset.delete",
    "benchmark.run", "benchmark.read", "benchmark.export", "benchmark.approve",
    "quickCompare.run", "quickCompare.read",
    "drift.view",
    "prompt.read", "prompt.create", "prompt.update", "prompt.delete",
  ],
  team_member: [
    "project.create", "project.read", "project.update",
    "preset.create", "preset.read", "preset.update",
    "collection.create", "collection.read", "collection.update",
    "dataset.create", "dataset.read", "benchmark.run", "benchmark.read", "benchmark.export",
    "quickCompare.run", "quickCompare.read",
    "drift.view",
    "prompt.read", "prompt.create", "prompt.update", "prompt.delete",
  ],
  viewer: [
    "project.read", "preset.read", "collection.read", "dataset.read", "benchmark.read",
    "quickCompare.read",
    "compliance.view", "billing.view", "audit.read", "report.export",
    "drift.view",
    "prompt.read",
  ],
};

const EXPECTED_ROLE_SCOPES: Record<RoleName, string> = {
  superadmin: "system",
  org_admin: "organization",
  org_member: "organization",
  team_admin: "team",
  team_member: "team",
  viewer: "organization",
};

// ── Permission keys ─────────────────────────────────────────────────

describe("PERMISSION_KEYS", () => {
  it("should contain all permissions listed in SYS-3", () => {
    for (const key of EXPECTED_PERMISSION_KEYS) {
      expect(PERMISSION_KEYS).toContain(key);
    }
  });

  it("should not contain any permissions not listed in SYS-3", () => {
    for (const key of PERMISSION_KEYS) {
      expect(EXPECTED_PERMISSION_KEYS).toContain(key);
    }
  });

  it("should have exactly 54 permissions", () => {
    expect(PERMISSION_KEYS).toHaveLength(54);
  });

  it("should have no duplicate keys", () => {
    const unique = new Set(PERMISSION_KEYS);
    expect(unique.size).toBe(PERMISSION_KEYS.length);
  });

  it("should use dot-notation (resource.action) for every key", () => {
    const dotNotation = /^[a-z][a-zA-Z]*\.[a-z]+$/;
    for (const key of PERMISSION_KEYS) {
      expect(key).toMatch(dotNotation);
    }
  });
});

// ── Permission definitions ──────────────────────────────────────────

describe("PERMISSION_DEFINITIONS", () => {
  it("should have one definition per PERMISSION_KEY", () => {
    expect(PERMISSION_DEFINITIONS).toHaveLength(PERMISSION_KEYS.length);
  });

  it("should map 1:1 to PERMISSION_KEYS in the same order", () => {
    const definitionKeys = PERMISSION_DEFINITIONS.map((d) => d.key);
    expect(definitionKeys).toEqual([...PERMISSION_KEYS]);
  });

  it("should have a non-empty description for every permission", () => {
    for (const def of PERMISSION_DEFINITIONS) {
      expect(def.description.length).toBeGreaterThan(0);
    }
  });

  it("should have no duplicate keys in definitions", () => {
    const keys = PERMISSION_DEFINITIONS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

// ── Role definitions ────────────────────────────────────────────────

describe("ROLE_DEFINITIONS", () => {
  it("should define exactly 6 system roles", () => {
    expect(ROLE_DEFINITIONS).toHaveLength(6);
  });

  it("should contain all expected role names", () => {
    const names = ROLE_DEFINITIONS.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining([...EXPECTED_ROLE_NAMES]));
  });

  it("should have no duplicate role names", () => {
    const names = ROLE_DEFINITIONS.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("should assign the correct scope to each role", () => {
    for (const role of ROLE_DEFINITIONS) {
      expect(role.scope).toBe(EXPECTED_ROLE_SCOPES[role.name]);
    }
  });

  it("should have a non-empty description for every role", () => {
    for (const role of ROLE_DEFINITIONS) {
      expect(role.description.length).toBeGreaterThan(0);
    }
  });

  it("should only reference valid PermissionKeys in role permissions", () => {
    const validKeys = new Set<string>(PERMISSION_KEYS);
    for (const role of ROLE_DEFINITIONS) {
      for (const perm of role.permissions) {
        expect(validKeys.has(perm)).toBe(true);
      }
    }
  });

  it("should have no duplicate permissions within any role", () => {
    for (const role of ROLE_DEFINITIONS) {
      const unique = new Set(role.permissions);
      expect(unique.size).toBe(role.permissions.length);
    }
  });
});

// ── Role-permission mappings (SYS-3 compliance) ─────────────────────

describe("Role-permission mappings match SYS-3 spec", () => {
  const roleMap = new Map(ROLE_DEFINITIONS.map((r) => [r.name, r]));

  for (const roleName of EXPECTED_ROLE_NAMES) {
    describe(`${roleName}`, () => {
      it("should exist in ROLE_DEFINITIONS", () => {
        expect(roleMap.has(roleName)).toBe(true);
      });

      it("should have exactly the permissions listed in SYS-3", () => {
        const role = roleMap.get(roleName)!;
        const actual = [...role.permissions].sort();
        const expected = [...EXPECTED_ROLE_PERMISSIONS[roleName]].sort();
        expect(actual).toEqual(expected);
      });

      it(`should have ${EXPECTED_ROLE_PERMISSIONS[roleName].length} permissions`, () => {
        const role = roleMap.get(roleName)!;
        expect(role.permissions).toHaveLength(
          EXPECTED_ROLE_PERMISSIONS[roleName].length,
        );
      });
    });
  }
});

// ── Superadmin special case ─────────────────────────────────────────

describe("superadmin role", () => {
  const superadmin = ROLE_DEFINITIONS.find((r) => r.name === "superadmin")!;

  it("should have system scope", () => {
    expect(superadmin.scope).toBe("system");
  });

  it("should have all permissions (full platform access)", () => {
    expect([...superadmin.permissions].sort()).toEqual(
      [...PERMISSION_KEYS].sort(),
    );
  });

  it("should reference the PERMISSION_KEYS array directly", () => {
    expect(superadmin.permissions).toBe(PERMISSION_KEYS);
  });
});

// ── Viewer role least-privilege check ───────────────────────────────

describe("viewer role", () => {
  const viewer = ROLE_DEFINITIONS.find((r) => r.name === "viewer")!;

  it("should only have read/view/export permissions (no write/create/manage/delete)", () => {
    const writeActions = ["create", "update", "delete", "manage", "run", "configure", "invite", "remove", "revoke", "generate"];
    for (const perm of viewer.permissions) {
      const action = perm.split(".")[1];
      expect(writeActions).not.toContain(action);
    }
  });

  it("should have organization scope", () => {
    expect(viewer.scope).toBe("organization");
  });
});

// ── Cross-role isolation checks ─────────────────────────────────────

describe("cross-role constraints", () => {
  it("only superadmin should have system.configure", () => {
    for (const role of ROLE_DEFINITIONS) {
      if (role.name === "superadmin") {
        expect(role.permissions).toContain("system.configure");
      } else {
        expect(role.permissions).not.toContain("system.configure");
      }
    }
  });

  it("only superadmin should have org.create and org.delete", () => {
    for (const role of ROLE_DEFINITIONS) {
      if (role.name === "superadmin") {
        expect(role.permissions).toContain("org.create");
        expect(role.permissions).toContain("org.delete");
      } else {
        expect(role.permissions).not.toContain("org.create");
        expect(role.permissions).not.toContain("org.delete");
      }
    }
  });

  it("only superadmin should have model.manage", () => {
    for (const role of ROLE_DEFINITIONS) {
      if (role.name === "superadmin") {
        expect(role.permissions).toContain("model.manage");
      } else {
        expect(role.permissions).not.toContain("model.manage");
      }
    }
  });

  it("team-scoped roles should not have org-level admin permissions", () => {
    const orgAdminPerms: PermissionKey[] = ["org.manage", "billing.manage", "apikey.create", "apikey.revoke"];
    for (const role of ROLE_DEFINITIONS) {
      if (role.scope === "team") {
        for (const perm of orgAdminPerms) {
          expect(role.permissions).not.toContain(perm);
        }
      }
    }
  });
});
