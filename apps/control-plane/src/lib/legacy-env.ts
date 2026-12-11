/**
 * Environment variables renamed with the product vocabulary (matcher and trials → Quick Compare). The old names are no longer read, so a deploy that still sets them
 * would silently lose those settings. Startup refuses them instead, naming the replacement.
 */

const RENAMED: Record<string, string> = {
  FEATURE_OPENROUTER_MODEL_MATCHER: "FEATURE_OPENROUTER_QUICK_COMPARE",
  FEATURE_OPENROUTER_TRIALS: "FEATURE_OPENROUTER_QUICK_COMPARE",
};

/** One line per old name that is set, e.g. "FEATURE_OPENROUTER_TRIALS is now FEATURE_OPENROUTER_QUICK_COMPARE". */
export function legacyEnvProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(env).sort()) {
    if (env[key] === undefined) continue;
    const renamed = RENAMED[key];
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
