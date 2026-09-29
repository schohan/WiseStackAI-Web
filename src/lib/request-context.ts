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

export function withRequestContext(fn: () => Promise<any>) {
  return asyncLocalStorage.run(
    { requestId: randomUUID() },
    fn
  );
}

export function getRequestId() {
  return asyncLocalStorage.getStore()?.requestId;
}