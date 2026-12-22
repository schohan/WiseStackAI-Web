import { isDevelopmentEnv, isTestEnv } from "./shared/node-env";

/**
 * Whether error pages may show developers the error behind them: under `pnpm dev`, and in a built
 * image only when ENVIRONMENT is dev or test. Anything else, including an unnamed environment, may
 * have real users.
 */
export function errorDetailsVisible(
  devServer: boolean = import.meta.env?.DEV ?? false,
  environment: string | undefined = process.env.ENVIRONMENT,
): boolean {
  return devServer || isDevelopmentEnv(environment) || isTestEnv(environment);
}

/** The error's stack and the causes under it, without the user name and password of any URL. */
export function describeError(error: unknown): string {
  const parts: string[] = [];
  let current = error;
  while (current != null && parts.length < 5) {
    const text = current instanceof Error ? (current.stack ?? `${current.name}: ${current.message}`) : String(current);
    parts.push(parts.length ? `Caused by: ${text}` : text);
    current = current instanceof Error ? current.cause : null;
  }
  return (parts.join("\n\n") || "No error was recorded.").replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/]*@/gi, "$1[redacted]@");
}
