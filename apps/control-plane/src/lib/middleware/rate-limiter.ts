interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS_PER_ORG = 1000;
const DEFAULT_MAX_REQUESTS_PER_USER = 100;

const orgLimits = new Map<string, RateLimitEntry>();
const userLimits = new Map<string, RateLimitEntry>();

export interface RateLimitOptions {
  windowMs?: number;
  maxRequestsPerOrg?: number;
  maxRequestsPerUser?: number;
}

function checkLimit(
  store: Map<string, RateLimitEntry>,
  key: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || now >= entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= maxRequests) {
    return false;
  }

  entry.count++;
  return true;
}

export function checkRateLimit(
  orgId: string,
  userId: string,
  options?: RateLimitOptions,
): Response | null {
  const windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
  const maxOrg = options?.maxRequestsPerOrg ?? DEFAULT_MAX_REQUESTS_PER_ORG;
  const maxUser = options?.maxRequestsPerUser ?? DEFAULT_MAX_REQUESTS_PER_USER;

  if (!checkLimit(orgLimits, orgId, maxOrg, windowMs)) {
    return new Response(
      JSON.stringify({
        error: "Rate limit exceeded for organization",
        code: "RATE_LIMIT_ORG",
      }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    );
  }

  if (!checkLimit(userLimits, `${orgId}:${userId}`, maxUser, windowMs)) {
    return new Response(
      JSON.stringify({
        error: "Rate limit exceeded for user",
        code: "RATE_LIMIT_USER",
      }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    );
  }

  return null;
}

export function resetRateLimits(): void {
  orgLimits.clear();
  userLimits.clear();
}
