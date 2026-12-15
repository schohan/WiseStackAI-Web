import { isDeployEnv, normalizeNodeEnv } from "../shared/node-env";

/**
 * Guards against migrating the wrong database. Applies when ENVIRONMENT is staging or production
 * ("stage" / "prod" count too). deploy/compose.yaml sets it for the image's `migrate`, and
 * scripts/initdb for `pnpm db:migrate` and `pnpm db:seed`. The database must be
 * `wisestack_<canonical>`, named in the URL's path, and with DB_MODE=atlas (the default) an Atlas
 * `mongodb+srv://…mongodb.net` URL. Returns the problems found; empty means go ahead.
 */
export function databaseTargetProblems(env: NodeJS.ProcessEnv): string[] {
  if (!isDeployEnv(env.ENVIRONMENT)) return [];
  const environment = normalizeNodeEnv(env.ENVIRONMENT); // staging | production
  const problems: string[] = [];
  const expected = `wisestack_${environment}`;
  const mode = env.DB_MODE || "atlas";
  if (!["atlas", "container", "host"].includes(mode)) problems.push("DB_MODE must be atlas, container or host.");
  const url = env.DATABASE_URL ?? "";
  if (!url) return [...problems, "Set DATABASE_URL."];
  if (env.DATABASE_NAME && env.DATABASE_NAME !== expected) {
    problems.push(`DATABASE_NAME must be ${expected} or unset.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [...problems, "DATABASE_URL is not a valid URL."];
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (dbName !== expected) {
    problems.push(`DATABASE_URL must name the database ${expected} in its path (found "${dbName}").`);
  }
  if (mode === "atlas") {
    if (parsed.protocol !== "mongodb+srv:") problems.push("DATABASE_URL must be an Atlas mongodb+srv:// URL (DB_MODE=atlas).");
    else if (!parsed.hostname.endsWith(".mongodb.net")) problems.push("DATABASE_URL host is not an Atlas cluster (*.mongodb.net).");
  }
  return problems;
}

/** Stops a command-line run (`pnpm db:migrate`, `pnpm db:seed`) that targets the wrong database. */
export function assertDatabaseTarget(env: NodeJS.ProcessEnv, label: string): void {
  const problems = databaseTargetProblems(env);
  if (problems.length) throw new Error(`[${label}] ${problems.join(" ")}`);
}
