import { asyncLocalStorage } from "../request-context";
import { logger } from "./logger";

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/**
 * A path that is safe to log: no query string, and long random segments (invite and password-reset
 * links, webhook secrets) replaced. Record ids stay, since they are what support searches for.
 */
export function loggablePath(path: string): string {
  return path
    .split(/[?#]/, 1)[0]!
    .split("/")
    .map((part) => {
      const secret = part.length >= 20 && /^[\w.~%=+-]+$/.test(part) && /[A-Z0-9]/.test(part);
      return secret && !OBJECT_ID.test(part) && !UUID.test(part) ? "[redacted]" : part;
    })
    .join("/");
}

/** The `code` and `error` an API answered with, so the log says what the user saw. */
async function refusal(response: Response): Promise<{ code?: string; error?: string }> {
  if (response.status < 400 || !response.headers.get("content-type")?.includes("json")) return {};
  try {
    const body = (await response.clone().json()) as { code?: unknown; error?: unknown };
    return {
      ...(typeof body?.code === "string" ? { code: body.code } : {}),
      ...(typeof body?.error === "string" ? { error: body.error.slice(0, 300) } : {}),
    };
  } catch {
    return {};
  }
}

/** The one line every handled request leaves: what was asked, who asked, what they got and how long it took. */
export async function logRequest(
  request: { method: string; path: string; route?: string },
  response: Response,
  startedAt: number,
): Promise<void> {
  const { status } = response;
  const db = asyncLocalStorage.getStore()?.db;
  const fields = {
    method: request.method,
    path: loggablePath(request.path),
    ...(request.route ? { route: request.route } : {}),
    status,
    durationMs: Math.round(performance.now() - startedAt),
    ...(db ? { dbCalls: db.calls, dbMs: db.ms } : {}),
    ...(await refusal(response)),
  };
  const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
  logger[level](fields, "request");
}
