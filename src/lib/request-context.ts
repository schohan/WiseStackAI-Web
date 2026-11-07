import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { ApiKeyAuthSession } from './middleware/auth';

export const asyncLocalStorage = new AsyncLocalStorage<{
  requestId: string;
  apiKeySession?: ApiKeyAuthSession;
}>();

/** Attach the bearer-key session for this request so permission checks can see it. */
export function bindApiKeySession(session: ApiKeyAuthSession | undefined): void {
  const store = asyncLocalStorage.getStore();
  if (store) store.apiKeySession = session;
}

export function getBoundApiKeySession(): ApiKeyAuthSession | undefined {
  return asyncLocalStorage.getStore()?.apiKeySession;
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

/** Accept an inbound id only when it cannot break a log line. */
export function requestIdFromHeader(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!REQUEST_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function withRequestContext(fn: () => Promise<any>, requestId?: string) {
  const id = requestIdFromHeader(requestId) ?? randomUUID();
  return asyncLocalStorage.run(
    { requestId: id },
    fn
  );
}

export function getRequestId() {
  return asyncLocalStorage.getStore()?.requestId;
}