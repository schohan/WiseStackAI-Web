/**
 * Environment variables renamed with the product vocabulary (matcher → Quick Compare,
 * evaluation → benchmark). The old names are no longer read, so a deploy that still sets them
 * would silently lose those settings. Startup refuses them instead, naming the replacement.
 */

const RENAMED: Record<string, string> = {
  FEATURE_OPENROUTER_MODEL_MATCHER: "FEATURE_OPENROUTER_QUICK_COMPARE",
  EXEC_FEATURE_OPENROUTER_MODEL_MATCHER: "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
  FEATURE_OPENROUTER_TRIALS: "FEATURE_OPENROUTER_QUICK_COMPARE",
  EXEC_FEATURE_OPENROUTER_TRIALS: "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
};

const RENAMED_PREFIXES: Array<[string, string]> = [
  ["EVALUATION_", "BENCHMARK_"],
  ["EXEC_EVALUATION_", "EXEC_BENCHMARK_"],
];

/** One line per old name that is set, e.g. "EVALUATION_BACKEND_URL is now BENCHMARK_BACKEND_URL". */
export function legacyEnvProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(env).sort()) {
    if (env[key] === undefined) continue;
    const prefix = RENAMED_PREFIXES.find(([old]) => key.startsWith(old));
    const renamed = RENAMED[key] ?? (prefix ? prefix[1] + key.slice(prefix[0].length) : undefined);
    if (renamed) problems.push(`${key} is now ${renamed}`);
  }
  return problems;
}

export class LegacyEnvError extends Error {
  constructor(problems: string[]) {
    super(`Rename these environment variables; the old names are no longer read: ${problems.join("; ")}.`);
    this.name = "LegacyEnvError";
  }
}

export function assertNoLegacyEnv(env: Record<string, string | undefined> = process.env): void {
  const problems = legacyEnvProblems(env);
  if (problems.length > 0) throw new LegacyEnvError(problems);
}
