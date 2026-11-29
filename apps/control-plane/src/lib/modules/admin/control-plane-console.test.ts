import { describe, expect, it } from "vitest";
import { listCapabilities } from "../../agent-access/catalog";
import {
  CONTROL_PLANE_COUNTERPARTS,
  controlPlaneOperationLabel,
  discoverControlPlaneOperations,
  groupControlPlaneOperations,
  resolveControlPlanePath,
} from "./control-plane-console";
import { getOperation } from "./execution-plane-console";

const sources = import.meta.glob<string>(
  ["../../../pages/api/**/*.{ts,js}", "../../../pages/.well-known/*.{ts,js}"],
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
    expect(keys).toContain("POST /api/orgs/{orgId}/quick-compare");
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
    expect(() => resolveControlPlanePath("/api/auth/{...all}", { all: "." })).toThrow();
    expect(() => resolveControlPlanePath("/api/orgs/{orgId}", {})).toThrow();
  });

  it("keeps benchmark steps together and assigns every operation to one workflow", () => {
    const groups = groupControlPlaneOperations(operations);
    expect(groups.flatMap(({ entries }) => entries)).toHaveLength(operations.length);

    const benchmarks = groups.find(({ name }) => name === "Benchmarks")?.entries ?? [];
    expect(benchmarks.slice(0, 4).map(controlPlaneOperationLabel)).toEqual([
      "Create benchmark",
      "Run benchmark",
      "Check benchmark status",
      "Get benchmark results",
    ]);
    expect(benchmarks.map(({ path }) => path)).toContain("/api/admin/ops/eval-runs");

    const synthesis = groups.find(({ name }) => name === "Dataset synthesis")?.entries ?? [];
    expect(synthesis.map(({ path }) => path)).toContain("/api/orgs/{orgId}/datasets/synthesis-jobs");
    const matcher = groups.find(({ name }) => name === "Quick Compare")?.entries ?? [];
    expect(matcher.map(({ path }) => path)).toContain("/api/orgs/{orgId}/quick-compare");
  });
});
