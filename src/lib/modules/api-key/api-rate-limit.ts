import type { Db, ObjectId } from "mongodb";
import { SystemConfigService } from "../system-config/system-config.service";
import { PLATFORM_DEFAULTS } from "../system-config/system-config.schema";
import { getApiRateLimitState, setApiRateLimitState } from "../../request-context";
import { logger } from "../../shared/logger";

/**
 * Requests per minute an organization's API keys may make together (`apiRateLimitPerMinute`).
 * Counted in MongoDB so every web replica shares one count: one document per org per minute,
 * removed by a TTL index (migration 047). Browser sessions are not counted.
 */
export const API_RATE_LIMITS_COLLECTION = "apiRateLimits";

const WINDOW_MS = 60_000;
/** How long a resolved limit is reused in this process before it is read again. */
const LIMIT_CACHE_MS = 30_000;

export interface ApiRateLimitDocument {
	/** `<orgId>:<window start in ms>` */
	_id: string;
	count: number;
	expiresAt: Date;
}

export interface ApiRateLimitState {
	limit: number;
	remaining: number;
	/** When the current window ends and the count starts again. */
	resetAt: Date;
	limited: boolean;
}

const limitCache = new Map<string, { limit: number; until: number }>();

/** For tests, or after changing the setting, to read the limit again at once. */
export function clearApiRateLimitCache(): void {
	limitCache.clear();
}

function validLimit(value: unknown): number | null {
	return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

/** The org's limit: its override, else its plan's, else the platform default. Cached for 30 s. */
export async function apiRateLimitFor(db: Db, orgId: ObjectId, now = Date.now()): Promise<number> {
	const key = orgId.toString();
	const cached = limitCache.get(key);
	if (cached && cached.until > now) return cached.limit;
	const configured = await new SystemConfigService(db).getConfigForOrg("apiRateLimitPerMinute", orgId);
	const limit = validLimit(configured) ?? PLATFORM_DEFAULTS.apiRateLimitPerMinute;
	limitCache.set(key, { limit, until: now + LIMIT_CACHE_MS });
	return limit;
}

async function increment(db: Db, id: string, expiresAt: Date): Promise<number> {
	const collection = db.collection<ApiRateLimitDocument>(API_RATE_LIMITS_COLLECTION);
	const update = () =>
		collection.findOneAndUpdate(
			{ _id: id },
			{ $inc: { count: 1 }, $setOnInsert: { expiresAt } },
			{ upsert: true, returnDocument: "after" },
		);
	try {
		return (await update())?.count ?? 1;
	} catch (err) {
		// Two replicas creating the same window at once: one insert loses; the retry updates it.
		if ((err as { code?: number }).code === 11000) return (await update())?.count ?? 1;
		throw err;
	}
}

/** Counts one request for the org in the current minute and says whether it is over the limit. */
export async function countApiRequest(
	db: Db,
	orgId: ObjectId,
	limit: number,
	now = Date.now(),
): Promise<ApiRateLimitState> {
	const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
	const resetAt = new Date(windowStart + WINDOW_MS);
	// Kept a minute past its window, so a slow TTL sweep never reuses a stale count.
	const count = await increment(db, `${orgId.toString()}:${windowStart}`, new Date(windowStart + 2 * WINDOW_MS));
	return { limit, remaining: Math.max(0, limit - count), resetAt, limited: count > limit };
}

export function rateLimitHeaders(state: ApiRateLimitState, now = Date.now()): Record<string, string> {
	const headers: Record<string, string> = {
		"X-RateLimit-Limit": String(state.limit),
		"X-RateLimit-Remaining": String(state.remaining),
		"X-RateLimit-Reset": String(Math.ceil(state.resetAt.getTime() / 1000)),
	};
	if (state.limited) headers["Retry-After"] = String(Math.max(1, Math.ceil((state.resetAt.getTime() - now) / 1000)));
	return headers;
}

export function rateLimitedResponse(state: ApiRateLimitState): Response {
	return new Response(
		JSON.stringify({
			error: `Too many requests: this organization's API keys may make ${state.limit} requests a minute. Try again after the time in Retry-After.`,
			code: "RATE_LIMITED",
		}),
		{ status: 429, headers: { "Content-Type": "application/json", ...rateLimitHeaders(state) } },
	);
}

/**
 * Counts this API-key request once and returns a 429 when the org is over its limit. A request
 * authenticates more than once (middleware guards, then the route), so the first decision is kept in
 * the request context. If the count can't be read the request goes through (fail open) and is logged.
 */
export async function enforceApiRateLimit(db: Db, orgId: ObjectId): Promise<Response | null> {
	const earlier = getApiRateLimitState();
	if (earlier !== undefined) return earlier?.limited ? rateLimitedResponse(earlier) : null;
	let state: ApiRateLimitState | null = null;
	try {
		state = await countApiRequest(db, orgId, await apiRateLimitFor(db, orgId));
	} catch (err) {
		logger.error({ orgId: orgId.toString(), err }, "API rate limit check failed; letting the request through");
	}
	setApiRateLimitState(state);
	return state?.limited ? rateLimitedResponse(state) : null;
}
