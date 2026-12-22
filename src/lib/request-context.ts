import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { ApiKeyAuthSession } from './middleware/auth';
import type { ApiRateLimitState } from './modules/api-key/api-rate-limit';

/** What the current request or job is. Every log line written inside it carries these ids. */
export interface RequestStore {
  requestId: string;
  /** The queued job being run, in the worker. */
  jobId?: string;
  orgId?: string;
  userId?: string;
  /** Database commands so far and their total time, for the request's closing log line. */
  db: { calls: number; ms: number };
  apiKeySession?: ApiKeyAuthSession;
  /** This request's API rate limit count: undefined until counted, null when the check failed open. */
  apiRateLimit?: ApiRateLimitState | null;
}

export const asyncLocalStorage = new AsyncLocalStorage<RequestStore>();

/** Name who the request is for once sign-in is known, so its log lines can be found by user or organization. */
export function bindRequestIdentity(identity: { userId?: string; orgId?: string }): void {
  const store = asyncLocalStorage.getStore();
  if (!store) return;
  if (identity.userId) store.userId = identity.userId;
  if (identity.orgId) store.orgId = identity.orgId;
}

/** Attach the bearer-key session for this request so permission checks can see it. */
export function bindApiKeySession(session: ApiKeyAuthSession | undefined): void {
  const store = asyncLocalStorage.getStore();
  if (store) store.apiKeySession = session;
}

export function getBoundApiKeySession(): ApiKeyAuthSession | undefined {
  return asyncLocalStorage.getStore()?.apiKeySession;
}

/** The API rate limit decision already made for this request, so it is counted once. */
export function getApiRateLimitState(): ApiRateLimitState | null | undefined {
  return asyncLocalStorage.getStore()?.apiRateLimit;
}

export function setApiRateLimitState(state: ApiRateLimitState | null): void {
  const store = asyncLocalStorage.getStore();
  if (store) store.apiRateLimit = state;
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

/** Accept an inbound id only when it cannot break a log line. */
export function requestIdFromHeader(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!REQUEST_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function withRequestContext<T>(
  fn: () => Promise<T>,
  requestId?: string,
  ids: Pick<RequestStore, "jobId" | "orgId" | "userId"> = {},
): Promise<T> {
  const id = requestIdFromHeader(requestId) ?? randomUUID();
  return asyncLocalStorage.run({ ...ids, requestId: id, db: { calls: 0, ms: 0 } }, fn);
}

export function getRequestId() {
  return asyncLocalStorage.getStore()?.requestId;
}
