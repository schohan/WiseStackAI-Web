import type { PermissionKey } from "../modules/rbac/rbac.schema";

export const CAPABILITY_GROUPS = [
  "Models",
  "Model matcher",
  "Evaluations",
  "Billing",
] as const;

export type CapabilityGroup = (typeof CAPABILITY_GROUPS)[number];
export type CapabilityCompletion = "sync" | "poll";

export interface CapabilityInput {
  name: string;
  type: "string" | "number" | "boolean" | "string[]";
  required: boolean;
  description: string;
}

export interface CapabilityExample {
  mcpArguments: Record<string, unknown>;
  curl: string;
}

export interface Capability {
  id: string;
  group: CapabilityGroup;
  summary: string;
  permission: PermissionKey;
  completion: CapabilityCompletion;
  inputs: CapabilityInput[];
  resultFields: CapabilityInput[];
  errors: string[];
  mcpTool: string;
  rest: { method: "GET" | "POST" | "PUT" | "DELETE"; path: string };
  restQueryAliases?: Record<string, string>;
  example: CapabilityExample;
}

const ORG = "org_123";
const ORIGIN = "https://app.example.com";

function curl(
  method: "GET" | "POST",
  path: string,
  args: Record<string, unknown>,
  body?: Record<string, unknown>,
  queryAliases?: Record<string, string>,
): string {
  let resolved = path.replace(":orgId", ORG);
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === "string") {
      resolved = resolved.replace(`:${key}`, value);
    }
  }
  const query = new URLSearchParams();
  if (method === "GET") {
    for (const [key, value] of Object.entries(args)) {
      if (resolved.includes(`:${key}`) || path.includes(`:${key}`)) continue;
      if (value === undefined) continue;
      query.set(queryAliases?.[key] ?? key, Array.isArray(value) ? value.join(",") : String(value));
    }
  }
  const qs = query.toString();
  const url = `${ORIGIN}${resolved}${qs ? `?${qs}` : ""}`;
  const lines = [
    `curl -sS -X ${method} ${JSON.stringify(url)}`,
    `  -H "Authorization: Bearer wsk_your_key"`,
    `  -H "Accept: application/json"`,
  ];
  if (body) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d ${JSON.stringify(JSON.stringify(body))}`);
  }
  return lines.join(" \\\n");
}

function entry(
  partial: Omit<Capability, "example"> & {
    exampleArgs: Record<string, unknown>;
    curlBody?: Record<string, unknown>;
  },
): Capability {
  const { exampleArgs, curlBody, ...rest } = partial;
  return {
    ...rest,
    example: {
      mcpArguments: exampleArgs,
      curl: curl(
        rest.rest.method === "GET" ? "GET" : "POST",
        rest.rest.path,
        exampleArgs,
        curlBody,
        rest.restQueryAliases,
      ),
    },
  };
}

const matcherQueryAliases = { categoryId: "category", providerSlugs: "providers" };

export const CAPABILITIES: readonly Capability[] = [
  entry({
    id: "find-cheap-models",
    group: "Models",
    summary:
      "Rank models in a scoring category. The list is the same scored preview the product uses to find lower-cost models.",
    permission: "modelMatcher.read",
    completion: "sync",
    mcpTool: "find_cheap_models",
    rest: { method: "GET", path: "/api/orgs/:orgId/model-matcher/preview" },
    restQueryAliases: matcherQueryAliases,
    inputs: [
      { name: "categoryId", type: "string", required: true, description: "Scoring category id." },
      { name: "providerSlugs", type: "string[]", required: false, description: "Limit the ranking to these providers." },
      { name: "topN", type: "number", required: false, description: "How many models to return." },
    ],
    resultFields: [
      { name: "models", type: "string[]", required: true, description: "Ranked models with score and cost." },
      { name: "totalMatching", type: "number", required: true, description: "How many models matched before topN." },
    ],
    errors: ["VALIDATION_ERROR", "API_ACCESS_DISABLED", "KEY_PERMISSION_DENIED"],
    exampleArgs: { categoryId: "text-generation", topN: 5 },
  }),
  entry({
    id: "compare-models",
    group: "Models",
    summary: "Compare selected models on cost, latency, and compliance.",
    permission: "model.browse",
    completion: "sync",
    mcpTool: "compare_models",
    rest: { method: "POST", path: "/api/orgs/:orgId/analysis/compare" },
    inputs: [
      { name: "modelIds", type: "string[]", required: true, description: "Two to ten model ids." },
      { name: "presetId", type: "string", required: false, description: "Optional preset used to interpret the comparison." },
    ],
    resultFields: [
      { name: "models", type: "string[]", required: true, description: "Models included in the comparison." },
      { name: "dimensions", type: "string", required: true, description: "Cost, latency, and compliance dimensions." },
    ],
    errors: ["VALIDATION_ERROR"],
    exampleArgs: { modelIds: ["model_a", "model_b"] },
    curlBody: { modelIds: ["model_a", "model_b"] },
  }),
  entry({
    id: "estimate-model-matcher",
    group: "Model matcher",
    summary: "Estimate credits for a model-matcher run and report whether the balance covers it.",
    permission: "modelMatcher.read",
    completion: "sync",
    mcpTool: "estimate_model_matcher",
    rest: { method: "GET", path: "/api/orgs/:orgId/model-matcher/estimate" },
    restQueryAliases: matcherQueryAliases,
    inputs: [
      { name: "categoryId", type: "string", required: true, description: "Scoring category to estimate." },
      { name: "providerSlugs", type: "string[]", required: false, description: "Provider filter." },
      { name: "topN", type: "number", required: false, description: "How many models would run." },
    ],
    resultFields: [
      { name: "creditsEstimated", type: "number", required: true, description: "Credits the run would spend." },
      { name: "balance", type: "number", required: true, description: "Current credit balance." },
      { name: "sufficient", type: "boolean", required: true, description: "Whether the balance covers the estimate." },
    ],
    errors: ["FEATURE_DISABLED", "VALIDATION_ERROR"],
    exampleArgs: { categoryId: "text-generation", topN: 3 },
  }),
  entry({
    id: "run-model-matcher",
    group: "Model matcher",
    summary: "Start a prompt bake-off against the top models in a category. Returns immediately with a match id.",
    permission: "modelMatcher.run",
    completion: "poll",
    mcpTool: "run_model_matcher",
    rest: { method: "POST", path: "/api/orgs/:orgId/model-matcher" },
    inputs: [
      { name: "presetId", type: "string", required: true, description: "Workspace preset the match belongs to." },
      { name: "categoryId", type: "string", required: true, description: "Scoring category." },
      { name: "prompt", type: "string", required: true, description: "Prompt sent to each model." },
      { name: "context", type: "string", required: false, description: "Optional extra context." },
      { name: "providerSlugs", type: "string[]", required: false, description: "Provider filter." },
      { name: "topN", type: "number", required: false, description: "How many ranked models to run." },
      { name: "inferenceIds", type: "string[]", required: false, description: "Run these models instead of the category top N." },
      { name: "teamId", type: "string", required: false, description: "Team id." },
      { name: "projectId", type: "string", required: false, description: "Project id." },
    ],
    resultFields: [
      { name: "matchId", type: "string", required: true, description: "Id to pass to get_model_matcher." },
      { name: "status", type: "string", required: true, description: "queued or running when the call returns." },
    ],
    errors: ["INSUFFICIENT_CREDITS", "FEATURE_DISABLED", "VALIDATION_ERROR"],
    exampleArgs: { presetId: "preset_123", categoryId: "text-generation", prompt: "Summarize this invoice." },
    curlBody: { presetId: "preset_123", categoryId: "text-generation", prompt: "Summarize this invoice." },
  }),
  entry({
    id: "get-model-matcher",
    group: "Model matcher",
    summary: "Read a model-matcher run. Call again until status is completed, failed, or cancelled.",
    permission: "modelMatcher.read",
    completion: "sync",
    mcpTool: "get_model_matcher",
    rest: { method: "GET", path: "/api/orgs/:orgId/model-matcher/:matchId" },
    inputs: [
      { name: "matchId", type: "string", required: true, description: "Id returned by run_model_matcher." },
    ],
    resultFields: [
      { name: "matchId", type: "string", required: true, description: "The match id." },
      { name: "status", type: "string", required: true, description: "queued, running, completed, failed, or cancelled." },
    ],
    errors: ["NOT_FOUND", "FEATURE_DISABLED"],
    exampleArgs: { matchId: "match_123" },
  }),
  entry({
    id: "set-model-matcher-winner",
    group: "Model matcher",
    summary: "Record the winning model on a completed match and write it onto the workspace shortlist.",
    permission: "modelMatcher.run",
    completion: "sync",
    mcpTool: "set_model_matcher_winner",
    rest: { method: "POST", path: "/api/orgs/:orgId/model-matcher/:matchId/winner" },
    inputs: [
      { name: "matchId", type: "string", required: true, description: "Completed match id." },
      { name: "inferenceId", type: "string", required: true, description: "Winning inference model id." },
      { name: "evaluationId", type: "string", required: false, description: "Optional evaluation to attach." },
    ],
    resultFields: [
      { name: "winnerModelId", type: "string", required: true, description: "Recorded winner." },
      { name: "shortlistStatus", type: "string", required: true, description: "How the shortlist was updated." },
    ],
    errors: ["VALIDATION_ERROR", "NOT_FOUND"],
    exampleArgs: { matchId: "match_123", inferenceId: "acme/alpha" },
    curlBody: { inferenceId: "acme/alpha" },
  }),
  entry({
    id: "estimate-evaluation",
    group: "Evaluations",
    summary: "Estimate credits for an evaluation and report whether the balance covers it.",
    permission: "evaluation.read",
    completion: "sync",
    mcpTool: "estimate_evaluation",
    rest: { method: "GET", path: "/api/orgs/:orgId/evaluations/:evaluationId/estimate" },
    inputs: [
      { name: "evaluationId", type: "string", required: true, description: "Evaluation to estimate." },
    ],
    resultFields: [
      { name: "estimatedCredits", type: "number", required: true, description: "Credits the run would spend." },
      { name: "creditBalance", type: "number", required: true, description: "Current balance." },
      { name: "sufficient", type: "boolean", required: true, description: "Whether the balance covers the estimate." },
    ],
    errors: ["NOT_FOUND"],
    exampleArgs: { evaluationId: "eval_123" },
  }),
  entry({
    id: "create-evaluation",
    group: "Evaluations",
    summary: "Create an evaluation definition. A non-draft evaluation needs a dataset, version, and model ids.",
    permission: "evaluation.run",
    completion: "sync",
    mcpTool: "create_evaluation",
    rest: { method: "POST", path: "/api/orgs/:orgId/evaluations" },
    inputs: [
      { name: "name", type: "string", required: true, description: "Evaluation name." },
      { name: "teamId", type: "string", required: true, description: "Team that owns the evaluation." },
      { name: "datasetId", type: "string", required: false, description: "Golden dataset id. Required unless draft is true." },
      { name: "datasetVersion", type: "number", required: false, description: "Dataset version. Required unless draft is true." },
      { name: "modelIds", type: "string[]", required: false, description: "Models to evaluate. Required unless draft is true." },
      { name: "presetId", type: "string", required: false, description: "Workspace preset." },
      { name: "draft", type: "boolean", required: false, description: "Create a draft without a dataset." },
    ],
    resultFields: [
      { name: "evaluationId", type: "string", required: true, description: "Id to pass to run_evaluation." },
      { name: "status", type: "string", required: true, description: "draft or the definition status." },
    ],
    errors: ["VALIDATION_ERROR", "NOT_FOUND"],
    exampleArgs: {
      name: "Invoice summary",
      teamId: "team_123",
      datasetId: "dataset_123",
      datasetVersion: 1,
      modelIds: ["model_a"],
    },
    curlBody: {
      name: "Invoice summary",
      teamId: "team_123",
      datasetId: "dataset_123",
      datasetVersion: 1,
      modelIds: ["model_a"],
    },
  }),
  entry({
    id: "run-evaluation",
    group: "Evaluations",
    summary: "Start an evaluation. Returns immediately with the evaluation id and run id.",
    permission: "evaluation.run",
    completion: "poll",
    mcpTool: "run_evaluation",
    rest: { method: "POST", path: "/api/orgs/:orgId/evaluations/:evaluationId/run" },
    inputs: [
      { name: "evaluationId", type: "string", required: true, description: "Evaluation to run." },
    ],
    resultFields: [
      { name: "evaluationId", type: "string", required: true, description: "Id to pass to get_evaluation." },
      { name: "runId", type: "string", required: true, description: "Run id for this execution." },
      { name: "status", type: "string", required: true, description: "queued or running when the call returns." },
    ],
    errors: ["INSUFFICIENT_CREDITS", "VALIDATION_ERROR"],
    exampleArgs: { evaluationId: "eval_123" },
  }),
  entry({
    id: "get-evaluation",
    group: "Evaluations",
    summary: "Read an evaluation. Call again until the run status is completed or failed.",
    permission: "evaluation.read",
    completion: "sync",
    mcpTool: "get_evaluation",
    rest: { method: "GET", path: "/api/orgs/:orgId/evaluations/:evaluationId" },
    inputs: [
      { name: "evaluationId", type: "string", required: true, description: "Evaluation id." },
    ],
    resultFields: [
      { name: "evaluationId", type: "string", required: true, description: "The evaluation id." },
      { name: "status", type: "string", required: true, description: "Current status." },
    ],
    errors: ["NOT_FOUND"],
    exampleArgs: { evaluationId: "eval_123" },
  }),
  entry({
    id: "get-evaluation-results",
    group: "Evaluations",
    summary: "Read stored results for an evaluation.",
    permission: "evaluation.read",
    completion: "sync",
    mcpTool: "get_evaluation_results",
    rest: { method: "GET", path: "/api/orgs/:orgId/evaluations/:evaluationId/results" },
    inputs: [
      { name: "evaluationId", type: "string", required: true, description: "Evaluation id." },
      { name: "skip", type: "number", required: false, description: "Results to skip." },
      { name: "limit", type: "number", required: false, description: "Page size." },
    ],
    resultFields: [
      { name: "results", type: "string[]", required: true, description: "Result rows." },
      { name: "total", type: "number", required: true, description: "Total result count." },
    ],
    errors: ["NOT_FOUND"],
    exampleArgs: { evaluationId: "eval_123", limit: 20 },
  }),
  entry({
    id: "get-credits",
    group: "Billing",
    summary: "Read the organization's remaining credit balance.",
    permission: "billing.view",
    completion: "sync",
    mcpTool: "get_credits",
    rest: { method: "GET", path: "/api/orgs/:orgId/billing/credits" },
    inputs: [],
    resultFields: [
      { name: "balance", type: "number", required: true, description: "Remaining credits." },
    ],
    errors: [],
    exampleArgs: {},
  }),
  entry({
    id: "get-credit-spend",
    group: "Billing",
    summary:
      "Read how credits were spent, grouped by run, team, project, and model, with each model's token rate.",
    permission: "billing.view",
    completion: "sync",
    mcpTool: "get_credit_spend",
    rest: { method: "GET", path: "/api/orgs/:orgId/spend" },
    inputs: [
      { name: "from", type: "string", required: false, description: "Range start, ISO date or YYYY-MM-DD. Defaults to 30 days before to." },
      { name: "to", type: "string", required: false, description: "Range end, ISO date or YYYY-MM-DD. Defaults to now." },
      { name: "teamId", type: "string", required: false, description: "Limit to one team." },
      { name: "projectId", type: "string", required: false, description: "Limit to one project." },
      { name: "workspaceId", type: "string", required: false, description: "Limit to one workspace." },
      { name: "reason", type: "string", required: false, description: "Activity filter, such as evaluation_run, model_matcher, or quick_prompt." },
    ],
    resultFields: [
      { name: "totalSpent", type: "number", required: true, description: "Net credits spent in the range." },
      { name: "previousTotalSpent", type: "number", required: true, description: "Net credits spent in the previous window of the same length." },
      { name: "byTeam", type: "string[]", required: true, description: "Spend ranked by team." },
      { name: "byProject", type: "string[]", required: true, description: "Spend ranked by project." },
      { name: "topRuns", type: "string[]", required: true, description: "Largest runs in the range." },
      { name: "byModel", type: "string[]", required: true, description: "Models and their token rates. Evaluations unless reason is set." },
      { name: "byMember", type: "string[]", required: true, description: "Spend ranked by the member who started the execution." },
    ],
    errors: ["VALIDATION_ERROR"],
    exampleArgs: { from: "2026-01-01", to: "2026-01-31" },
  }),
  entry({
    id: "get-billing-status",
    group: "Billing",
    summary: "Read the current plan, limits, and credit balance.",
    permission: "billing.view",
    completion: "sync",
    mcpTool: "get_billing_status",
    rest: { method: "GET", path: "/api/orgs/:orgId/billing" },
    inputs: [],
    resultFields: [
      { name: "plan", type: "string", required: true, description: "Current plan." },
      { name: "creditBalance", type: "number", required: true, description: "Remaining credits." },
    ],
    errors: ["NOT_FOUND"],
    exampleArgs: {},
  }),
  entry({
    id: "open-billing-portal",
    group: "Billing",
    summary:
      "Open the Stripe Customer Portal, where invoices and payment methods live. There is no separate invoice list.",
    permission: "billing.manage",
    completion: "sync",
    mcpTool: "open_billing_portal",
    rest: { method: "POST", path: "/api/orgs/:orgId/billing/portal" },
    inputs: [
      { name: "returnUrl", type: "string", required: true, description: "URL Stripe sends the user back to." },
    ],
    resultFields: [
      { name: "url", type: "string", required: true, description: "Customer Portal URL." },
    ],
    errors: ["STRIPE_NOT_CONFIGURED", "BILLING_NOT_FOUND"],
    exampleArgs: { returnUrl: "https://app.example.com/app/settings/billing" },
    curlBody: { returnUrl: "https://app.example.com/app/settings/billing" },
  }),
];

export function listCapabilities(): readonly Capability[] {
  return CAPABILITIES;
}

export function getCapability(id: string): Capability | undefined {
  return CAPABILITIES.find((entry) => entry.id === id || entry.mcpTool === id);
}

export function capabilitiesByGroup(): { group: CapabilityGroup; entries: Capability[] }[] {
  return CAPABILITY_GROUPS.map((group) => ({
    group,
    entries: CAPABILITIES.filter((entry) => entry.group === group),
  }));
}
