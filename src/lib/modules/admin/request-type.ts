/**
 * What a logged request or job was about, in words support uses: "Invites", "Payments and plans".
 * Browser-safe: the logs page lists the types from here.
 */
export const REQUEST_TYPES = {
  signups: "Sign-ups and new organizations",
  signin: "Sign-in and passwords",
  invites: "Invites",
  members: "Members, teams and settings",
  payments: "Payments and plans",
  projects: "Projects and prompts",
  comparisons: "Comparisons",
  benchmarks: "Benchmarks and decisions",
  datasets: "Datasets",
  watches: "Watches and alerts",
  models: "Models and collections",
  spend: "Spend and reports",
  compliance: "Compliance and audit",
  integrations: "API keys, webhooks and agents",
  admin: "Platform admin",
  pages: "Page views",
  other: "Other",
} as const;

export type RequestType = keyof typeof REQUEST_TYPES;

export function isRequestType(value: unknown): value is RequestType {
  return typeof value === "string" && Object.hasOwn(REQUEST_TYPES, value);
}

/** By the first part of the path after `/api/`, or after `/api/orgs/{orgId}/`. */
const BY_RESOURCE: Record<string, RequestType> = {
  account: "signin",
  user: "signin",
  me: "members",
  members: "members",
  teams: "members",
  "ai-defaults": "members",
  "model-access": "members",
  "run-limits": "members",
  invites: "invites",
  billing: "payments",
  projects: "projects",
  "prompt-templates": "projects",
  "quick-compare": "comparisons",
  "quick-prompts": "comparisons",
  benchmarks: "benchmarks",
  "benchmark-scenarios": "benchmarks",
  decisions: "benchmarks",
  "pass-mark": "benchmarks",
  datasets: "datasets",
  "sample-datasets": "datasets",
  drift: "watches",
  "prompt-watches": "watches",
  notifications: "watches",
  analysis: "models",
  models: "models",
  providers: "models",
  registry: "models",
  "model-collections": "models",
  dashboard: "pages",
  examples: "pages",
  finops: "spend",
  spend: "spend",
  reports: "spend",
  compliance: "compliance",
  audit: "compliance",
  "api-keys": "integrations",
  webhooks: "integrations",
  mcp: "integrations",
  a2a: "integrations",
  admin: "admin",
  superadmin: "admin",
};

const BY_JOB: Record<string, RequestType> = {
  quick_compare: "comparisons",
  quick_prompt: "comparisons",
  benchmark_run: "benchmarks",
  golden_synthesis: "datasets",
  drift_prompt_check: "watches",
  registry_refresh: "admin",
  auto_top_off: "payments",
};

/** Requests worth a name of their own: method, then the path with `*` for each id. First match wins. */
export const NAMED_REQUESTS: Array<[method: string, path: string, name: string]> = [
  ["POST", "/api/auth/sign-up/*", "Create account"],
  ["POST", "/api/auth/sign-in/*", "Sign in"],
  ["POST", "/api/auth/sign-out", "Sign out"],
  ["POST", "/api/auth/request-password-reset", "Ask for a password reset"],
  ["POST", "/api/auth/reset-password", "Reset password"],
  ["POST", "/api/orgs", "Create organization"],
  ["POST", "/api/orgs/*/invites", "Invite someone"],
  ["POST", "/api/orgs/*/invites/*/resend", "Resend invite"],
  ["DELETE", "/api/orgs/*/invites/*", "Cancel invite"],
  ["POST", "/api/invites/*", "Accept invite"],
  ["GET", "/invites/*", "Open invite link"],
  ["PUT", "/api/orgs/*/members/*", "Change member"],
  ["DELETE", "/api/orgs/*/members/*", "Remove member"],
  ["POST", "/api/orgs/*/members/*/deactivate", "Deactivate member"],
  ["POST", "/api/orgs/*/members/*/reactivate", "Reactivate member"],
  ["POST", "/api/orgs/*/billing/checkout", "Start checkout"],
  ["POST", "/api/orgs/*/billing/portal", "Open billing portal"],
  ["POST", "/api/orgs/*/billing/subscription/change-plan", "Change plan"],
  ["POST", "/api/orgs/*/billing/subscription/cancel", "Cancel plan"],
  ["POST", "/api/orgs/*/billing/subscription/reactivate", "Reactivate plan"],
  ["POST", "/api/orgs/*/billing/mock-purchase", "Buy credits (test payment)"],
  ["POST", "/api/orgs/*/billing/mock-change-plan", "Change plan (test payment)"],
  ["POST", "/api/webhooks/stripe", "Stripe event"],
  ["POST", "/api/orgs/*/projects", "Create project"],
  ["POST", "/api/orgs/*/quick-compare", "Run comparison"],
  ["POST", "/api/orgs/*/quick-compare/*/rerun", "Rerun comparison"],
  ["POST", "/api/orgs/*/benchmarks", "Create benchmark"],
  ["POST", "/api/orgs/*/benchmarks/*/run", "Run benchmark"],
  ["POST", "/api/orgs/*/datasets", "Create dataset"],
  ["POST", "/api/orgs/*/datasets/synthesis-jobs", "Generate dataset"],
  ["POST", "/api/orgs/*/api-keys", "Create API key"],
];

export interface LoggedCall {
  method?: string | null;
  path?: string | null;
  jobType?: string | null;
}

export function requestTypeOf({ method, path, jobType }: LoggedCall): RequestType {
  if (!path) return (jobType && BY_JOB[jobType]) || "other";
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "invites") return "invites";
  if (parts[0] !== "api") return "pages";

  const [, area, second, third] = parts;
  if (area === "auth") return second === "sign-up" ? "signups" : "signin";
  if (area === "webhooks") return "payments"; // Only Stripe calls in; an organization's own are under /orgs.
  if (area === "admin" && second === "billing") return "payments";
  if (area === "orgs") {
    if (!second) return method === "POST" ? "signups" : "members";
    if (!third) return "members";
    if (third === "members" && parts.at(-1) === "password") return "signin";
    if (parts.includes("watch") || parts.includes("prompt-watches") || parts.includes("drift-watch")) return "watches";
    return BY_RESOURCE[third] ?? "other";
  }
  return BY_RESOURCE[area ?? ""] ?? "other";
}

/** "Invite someone" for a request with a name of its own, else null. */
export function requestNameOf({ method, path, jobType }: LoggedCall): string | null {
  if (!path) return jobType ? `${sentence(jobType)} job` : null;
  const parts = path.split("/");
  const named = NAMED_REQUESTS.find(([wantedMethod, wantedPath]) => {
    const wanted = wantedPath.split("/");
    return (
      wantedMethod === method &&
      wanted.length === parts.length &&
      wanted.every((part, index) => part === "*" || part === parts[index])
    );
  });
  return named?.[2] ?? null;
}

function sentence(value: string): string {
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Whether the request could change something. Reads are most of the traffic and seldom the question. */
export function changesSomething({ method, path }: LoggedCall): boolean {
  if (!path) return true;
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
}
