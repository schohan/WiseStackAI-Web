import { listCapabilities } from "../../agent-access/catalog";

export interface ControlPlaneOperation {
  method: string;
  path: string;
  audience: "Customer API" | "Dashboard" | "Operator" | "Service integration";
  documentation?: string;
}

const exportedMethods = /^(?:export\s+(?:async\s+)?(?:function|const)\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|ALL)\b|export\s*\{([^}]+)\})/gm;
const httpMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "ALL"]);

export function discoverControlPlaneOperations(sources: Record<string, string>): ControlPlaneOperation[] {
  const documented = new Map<string, string>(
    listCapabilities().map(({ id, rest }) => [
      rest.method + " " + rest.path.replace(/:(\w+)/g, "{$1}"),
      "/docs/api/" + id,
    ]),
  );
  const operations: ControlPlaneOperation[] = [];
  for (const [file, source] of Object.entries(sources)) {
    const path = file
      .replace(/^.*\/pages(?=\/)/, "")
      .replace(/\.(?:ts|js)$/, "")
      .replace(/\/index$/, "")
      .replace(/\[([^\]]+)\]/g, "{$1}");
    const methods = new Set<string>();
    for (const match of source.matchAll(exportedMethods)) {
      if (match[1]) methods.add(match[1]);
      else for (const part of match[2].split(",")) {
        const name = part.trim().split(/\s+as\s+/).at(-1);
        if (name && httpMethods.has(name)) methods.add(name);
      }
    }
    for (const method of methods) {
      const documentation = documented.get(method + " " + path);
      const audience =
        documentation || path === "/api/mcp" || path === "/api/a2a" || path.startsWith("/.well-known/")
          ? "Customer API"
          : /^\/api\/(admin|superadmin)(\/|$)/.test(path)
            ? "Operator"
            : /^\/api\/(internal|webhooks)(\/|$)/.test(path)
              ? "Service integration"
              : "Dashboard";
      operations.push({ method, path, audience, documentation });
    }
  }
  return operations.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

export function resolveControlPlanePath(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\.\.\.)?([^}]+)\}/g, (_, rest: string | undefined, name: string) => {
    const value = params[name]?.trim() ?? "";
    const segments = rest ? value.split("/") : [value];
    if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
      throw new Error("Enter a valid " + name + ".");
    }
    return segments.map(encodeURIComponent).join("/");
  });
}

// Customer workflows may expose a different resource or combine several execution calls.
export const CONTROL_PLANE_COUNTERPARTS: Record<string, string> = {
  healthz: "GET /api/admin/ops/overview",
  readyz: "GET /api/admin/ops/overview",
  "admin-overview": "GET /api/admin/ops/overview",
  "admin-evals": "GET /api/admin/ops/eval-runs",
  "admin-synthesis-list": "GET /api/admin/ops/synthesis-jobs",
  "admin-matcher-list": "GET /api/admin/ops/model-matcher-jobs",
  "admin-eval": "GET /api/admin/ops/execution-plane/evals/{jobId}",
  "admin-synthesis": "GET /api/admin/ops/execution-plane/synthesis/{jobId}",
  "admin-matcher": "GET /api/admin/ops/execution-plane/model-matcher/{jobId}",
  "evals-run": "POST /api/orgs/{orgId}/evaluations/{evaluationId}/run",
  "evals-status": "GET /api/orgs/{orgId}/evaluations/{evaluationId}",
  "evals-results": "GET /api/orgs/{orgId}/evaluations/{evaluationId}/results",
  "evals-trace": "GET /api/orgs/{orgId}/evaluations/{evaluationId}/traces",
  "evals-cancel": "DELETE /api/orgs/{orgId}/evaluations/{evaluationId}",
  "synthesis-run": "POST /api/orgs/{orgId}/datasets/synthesis-jobs",
  "synthesis-status": "GET /api/orgs/{orgId}/datasets/synthesis-jobs/{jobId}",
  "synthesis-results": "GET /api/orgs/{orgId}/datasets/synthesis-jobs/{jobId}",
  "synthesis-cancel": "DELETE /api/orgs/{orgId}/datasets/synthesis-jobs/{jobId}",
  "matcher-run": "POST /api/orgs/{orgId}/model-matcher",
  "matcher-status": "GET /api/orgs/{orgId}/model-matcher/{matchId}",
  "matcher-results": "GET /api/orgs/{orgId}/model-matcher/{matchId}",
  "matcher-cancel": "DELETE /api/orgs/{orgId}/model-matcher/{matchId}",
};
