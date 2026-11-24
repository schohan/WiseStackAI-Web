import { describe, expect, it } from "vitest";
import { listCapabilities } from "../../agent-access/catalog";
import {
  CONTROL_PLANE_COUNTERPARTS,
  discoverControlPlaneOperations,
  resolveControlPlanePath,
} from "./control-plane-console";
import { getOperation } from "./execution-plane-console";

const sources = import.meta.glob<string>(
  ["/src/pages/api/**/*.{ts,js}", "/src/pages/.well-known/*.{ts,js}"],
  { eager: true, query: "?raw", import: "default" },
);
const operations = discoverControlPlaneOperations(sources);
const keys = operations.map(({ method, path }) => method + " " + path);

describe("control plane console catalog", () => {
  it("lists route files, method aliases, catch-alls, and discovery documents", () => {
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(operations.map(({ path }) => path)).size).toBe(Object.keys(sources).length);
    expect(keys).toContain("ALL /api/auth/{...all}");
    expect(keys).toContain("GET /.well-known/agent-card.json");
    expect(keys).toContain("POST /api/orgs/{orgId}/trials");
    expect(keys).toContain("DELETE /api/mcp");
  });

  it("matches each documented customer REST operation and each cross-plane link", () => {
    for (const { rest, id } of listCapabilities()) {
      const path = rest.path.replace(/:(\w+)/g, "{$1}");
      expect(operations).toContainEqual({
        method: rest.method,
        path,
        audience: "Customer API",
        documentation: "/docs/api/" + id,
      });
    }
    for (const [id, key] of Object.entries(CONTROL_PLANE_COUNTERPARTS)) {
      expect(getOperation(id), id).toBeDefined();
      expect(keys).toContain(key);
    }
    expect(operations.find(({ path }) => path === "/api/admin/logs")?.audience).toBe("Operator");
  });

  it("encodes path parameters and rejects catch-all traversal", () => {
    expect(resolveControlPlanePath("/api/orgs/{orgId}", { orgId: "north west" })).toBe("/api/orgs/north%20west");
    expect(resolveControlPlanePath("/api/auth/{...all}", { all: "sign-in/email" })).toBe("/api/auth/sign-in/email");
    expect(() => resolveControlPlanePath("/api/auth/{...all}", { all: "../admin" })).toThrow();
    expect(() => resolveControlPlanePath("/api/orgs/{orgId}", {})).toThrow();
  });
});
