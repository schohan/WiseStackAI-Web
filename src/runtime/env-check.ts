/**
 * Startup settings check for the container image. Every command runs it first, so a deploy with
 * a missing or wrong setting fails at once with the names, not later on the first request or job.
 * `main.mjs check-env` runs it alone.
 */
import { stripeKeyMode, stripeKeyProblem } from "../lib/features/billing/workflows/accounts/stripe-key";
import { isDeployEnv, isProductionEnv, llmOverrideAllowed } from "../lib/shared/node-env";

export type RuntimeCommand = "web" | "worker" | "all" | "migrate" | "maintenance";

export interface EnvCheckResult {
  /** Settings that must be set and aren't. */
  missing: string[];
  /** Settings that are set but wrong, as sentences. */
  problems: string[];
}

function has(env: NodeJS.ProcessEnv, name: string): boolean {
  return (env[name] ?? "").trim() !== "";
}

export function checkEnv(env: NodeJS.ProcessEnv, command: RuntimeCommand): EnvCheckResult {
  const missing: string[] = [];
  const problems: string[] = [];
  const need = (name: string) => {
    if (!has(env, name)) missing.push(name);
  };
  const production = isProductionEnv(env.NODE_ENV);
  const serves = command === "web" || command === "all";
  const runsJobs = command === "worker" || command === "all";

  if (!has(env, "DATABASE_URL") && !has(env, "DATABASE_HOST")) missing.push("DATABASE_URL");

  if (production && serves) {
    need("BETTER_AUTH_SECRET");
    need("BETTER_AUTH_URL");
  }
  // Provider keys are stored sealed with it; web stores them, the worker and maintenance read them.
  if (production && command !== "migrate") need("PROVIDER_CREDENTIALS_KEY");

  const inference = (env.INFERENCE_MODE ?? "").trim().toLowerCase();
  if (inference && inference !== "live" && inference !== "mock") {
    problems.push(`INFERENCE_MODE must be live or mock (got "${env.INFERENCE_MODE}").`);
  }
  if (has(env, "LLM_OVERRIDE_URL") && (serves || runsJobs) && !llmOverrideAllowed(env.NODE_ENV, env.ENVIRONMENT)) {
    problems.push("LLM_OVERRIDE_URL is for development and the dev and test environments only; unset it.");
  }

  const stripeKey = (env.STRIPE_SECRET_KEY ?? "").trim();
  if (stripeKey && command !== "migrate") {
    const problem = stripeKeyProblem(stripeKey, env.ENVIRONMENT);
    if (problem) problems.push(problem);
    // Without it every webhook is refused, so nobody's plan would renew.
    if (production && serves) need("STRIPE_WEBHOOK_SECRET");
    if (stripeKeyMode(stripeKey) === "live" && /^(true|1)$/i.test((env.BILLING_MOCK_PAYMENTS ?? "").trim())) {
      problems.push("BILLING_MOCK_PAYMENTS gives plans and credits away; unset it where STRIPE_SECRET_KEY is a live key.");
    }
  }

  const storage = (env.FILE_STORAGE_PROVIDER ?? "local").trim().toLowerCase();
  if (storage === "s3") {
    need("FILE_STORAGE_S3_BUCKET");
  } else if (storage !== "local") {
    problems.push(`FILE_STORAGE_PROVIDER must be local or s3 (got "${env.FILE_STORAGE_PROVIDER}").`);
  } else if (production && command !== "all" && command !== "migrate") {
    // Web stores uploads and the worker reads them, in separate containers that may run on
    // separate hosts. Only object storage is shared by both.
    problems.push("FILE_STORAGE_PROVIDER=local keeps uploads on one container's disk; use s3 (AWS, R2, GCS, or the SeaweedFS container in deploy/compose.yaml).");
  }

  const role = (env.ROLE ?? "").trim().toLowerCase();
  if (role && role !== "web" && role !== "worker" && role !== "all") {
    problems.push(`ROLE must be web, worker or all (got "${env.ROLE}").`);
  }

  if (command === "migrate" && isDeployEnv(env.ENVIRONMENT)) {
    need("SUPERADMIN_EMAIL");
    need("SUPERADMIN_PASSWORD");
  }

  return { missing, problems };
}

export function formatEnvCheck(command: RuntimeCommand, result: EnvCheckResult): string {
  const lines = [`Settings check for "${command}" failed:`];
  if (result.missing.length) lines.push(`  missing: ${result.missing.join(", ")}`);
  for (const problem of result.problems) lines.push(`  ${problem}`);
  return lines.join("\n");
}
