import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export const asyncLocalStorage = new AsyncLocalStorage<{
  requestId: string;
}>();

export function withRequestContext(fn: () => Promise<any>) {
  return asyncLocalStorage.run(
    { requestId: randomUUID() },
    fn
  );
}

export function getRequestId() {
  return asyncLocalStorage.getStore()?.requestId;
}