import { randomUUID } from "node:crypto";
import { getRequestId } from "../../request-context";
import { logger } from "../../shared/logger";

/**
 * One id ties a browser request to the execution-plane call and the lines
 * written for that call. The same value is sent on x-request-id.
 */

export const EXECUTION_PLANE_REQUEST_ID_HEADER = "x-request-id";

const SECRET_NAMES = new Set([
  "api_key",
  "apikey",
  "authorization",
  "password",
  "secret",
  "token",
  "credential",
  "credentials",
  "hec_token",
]);

const SECRET_SUFFIXES = [
  "_api_key",
  "_token",
  "_secret",
  "_password",
  "_credential",
  "_credentials",
];

const MAX_DEPTH = 6;
const MAX_STRING = 2_000;
const MAX_ITEMS = 50;

/** Request options for `executionPlaneFetch`; the URL is its first argument. */
export type ExecutionPlaneCall = {
  method: string;
  token?: string;
  /** JSON body. Omitted for calls that send no body. */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export function executionPlaneRequestId(): string {
  return getRequestId() ?? randomUUID();
}

function isSecret(key: string): boolean {
  const name = key.toLowerCase().replace(/-/g, "_");
  return SECRET_NAMES.has(name) || SECRET_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function redactValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map((item) => redactValue(item, depth + 1));
    if (value.length > MAX_ITEMS) items.push({ truncatedItems: value.length - MAX_ITEMS });
    return items;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = isSecret(key) ? "[redacted]" : redactValue(item, depth + 1);
    }
    return out;
  }
  return undefined;
}

/** Params safe to store. Secret fields are removed before the line is written. */
export function redactRequestParams(value: unknown): unknown {
  try {
    return redactValue(value, 0);
  } catch {
    return "[unloggable]";
  }
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split("?")[0] ?? url;
  }
}

function queryParams(url: string): Record<string, string> {
  try {
    const params: Record<string, string> = {};
    new URL(url).searchParams.forEach((value, key) => {
      params[key] = value;
    });
    return params;
  } catch {
    return {};
  }
}

function requestParams(url: string, body: unknown): unknown {
  if (body !== undefined) return redactRequestParams(body);
  return queryParams(url);
}

function logRequest(input: {
  requestId: string;
  method: string;
  url: string;
  params: unknown;
}): void {
  const path = pathOf(input.url);
  logger.info(
    {
      action: "execution plane request",
      requestId: input.requestId,
      method: input.method,
      path,
      params: input.params,
      target: "execution-plane",
    },
    `${input.method} ${path} requestId=${input.requestId}`,
  );
}

function logResponse(input: {
  requestId: string;
  method: string;
  url: string;
  status: number;
}): void {
  const path = pathOf(input.url);
  logger.info(
    {
      action: "execution plane response",
      requestId: input.requestId,
      method: input.method,
      path,
      status: input.status,
      target: "execution-plane",
    },
    `${input.method} ${path} ${input.status} requestId=${input.requestId}`,
  );
}

function logTransportError(input: {
  requestId: string;
  method: string;
  url: string;
  params: unknown;
  err: unknown;
}): void {
  const path = pathOf(input.url);
  const cause = input.err instanceof Error ? input.err : new Error(String(input.err));
  logger.error(
    {
      action: "execution plane request",
      requestId: input.requestId,
      method: input.method,
      path,
      params: input.params,
      target: "execution-plane",
      errorMessage: cause.message.slice(0, 500),
    },
    `${input.method} ${path} failed requestId=${input.requestId}`,
  );
}

/**
 * Call the execution plane and write the sent request id plus params.
 * The id is the active browser request id when one exists.
 */
export async function executionPlaneFetch(url: string, init: ExecutionPlaneCall): Promise<Response> {
  const requestId = executionPlaneRequestId();
  const params = requestParams(url, init.body);
  const headers: Record<string, string> = {
    ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
    ...init.headers,
    [EXECUTION_PLANE_REQUEST_ID_HEADER]: requestId,
  };
  logRequest({ requestId, method: init.method, url, params });
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method,
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      ...(init.signal ? { signal: init.signal } : {}),
    });
  } catch (err) {
    logTransportError({ requestId, method: init.method, url, params, err });
    throw err;
  }
  logResponse({ requestId, method: init.method, url, status: response.status });
  return response;
}
