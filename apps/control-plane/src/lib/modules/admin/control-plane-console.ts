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

const workflowByResource: Partial<Record<string, string>> = {
  account: "Accounts & authentication",
  auth: "Accounts & authentication",
  me: "Accounts & authentication",
  user: "Accounts & authentication",
  users: "Accounts & authentication",
  "api-keys": "API keys",
  a2a: "Agent protocols & discovery",
  mcp: "Agent protocols & discovery",
  audit: "Audit & compliance",
  compliance: "Audit & compliance",
  provenance: "Audit & compliance",
  billing: "Billing & spend",
  finops: "Billing & spend",
  spend: "Billing & spend",
  reports: "Billing & spend",
  datasets: "Datasets",
  "sample-datasets": "Datasets",
  decisions: "Evaluations",
  "eval-runs": "Evaluations",
  evals: "Evaluations",
  "evaluation-scenarios": "Evaluations",
  evaluations: "Evaluations",
  drift: "Drift monitoring",
  examples: "Examples",
  invites: "Organizations, teams & access",
  members: "Organizations, teams & access",
  organizations: "Organizations, teams & access",
  orgs: "Organizations, teams & access",
  teams: "Organizations, teams & access",
  workspaces: "Organizations, teams & access",
  analysis: "Model catalog & providers",
  "model-collections": "Model catalog & providers",
  models: "Model catalog & providers",
  "platform-models": "Model catalog & providers",
  "provider-connections": "Model catalog & providers",
  providers: "Model catalog & providers",
  registry: "Model catalog & providers",
  "registry-refresh-jobs": "Model catalog & providers",
  "model-matcher": "Model Matcher",
  "model-matcher-jobs": "Model Matcher",
  "trial-jobs": "Model Matcher",
  trials: "Model Matcher",
  presets: "Presets & prompts",
  "prompt-templates": "Presets & prompts",
  "quick-prompts": "Presets & prompts",
  synthesis: "Dataset synthesis",
  "synthesis-jobs": "Dataset synthesis",
  webhooks: "Webhooks",
};

export function controlPlaneWorkflow(path: string): string {
  const [, prefix, area, resource, subresource, jobResource] = path.split("/");
  if (prefix === ".well-known") return "Agent protocols & discovery";
  if (prefix !== "api") return "Other";
  if (area === "orgs" && resource?.startsWith("{")) {
    if (subresource === "datasets" && jobResource === "synthesis-jobs") return "Dataset synthesis";
    return workflowByResource[subresource ?? ""] ?? "Organizations, teams & access";
  }
  if (area === "admin" && resource === "ops") {
    const workload = subresource === "execution-plane" ? jobResource : subresource;
    return workflowByResource[workload ?? ""] ?? "Platform operations";
  }
  if (area === "admin") return workflowByResource[resource ?? ""] ?? "Platform administration";
  if (area === "superadmin") return "Platform administration";
  if (area === "internal") return workflowByResource[resource ?? ""] ?? "Platform operations";
  return workflowByResource[area ?? ""] ?? "Other";
}

const evaluationSteps = new Map([
  ["POST /api/orgs/{orgId}/evaluations", "Create evaluation"],
  ["POST /api/orgs/{orgId}/evaluations/{evaluationId}/run", "Run evaluation"],
  ["GET /api/orgs/{orgId}/evaluations/{evaluationId}", "Check evaluation status"],
  ["GET /api/orgs/{orgId}/evaluations/{evaluationId}/results", "Get evaluation results"],
  ["GET /api/orgs/{orgId}/evaluations/{evaluationId}/traces", "Get evaluation traces"],
]);

export function controlPlaneOperationLabel(operation: ControlPlaneOperation): string | undefined {
  return evaluationSteps.get(operation.method + " " + operation.path);
}

export function groupControlPlaneOperations(operations: ControlPlaneOperation[]) {
  const groups = new Map<string, ControlPlaneOperation[]>();
  for (const operation of operations) {
    const name = controlPlaneWorkflow(operation.path);
    const group = groups.get(name) ?? [];
    group.push(operation);
    groups.set(name, group);
  }
  const steps = [...evaluationSteps.values()];
  const stepOrder = (operation: ControlPlaneOperation) => {
    const label = controlPlaneOperationLabel(operation);
    return label ? steps.indexOf(label) : steps.length;
  };
  groups.get("Evaluations")?.sort((a, b) => stepOrder(a) - stepOrder(b));
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, entries]) => ({ name, entries }));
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
