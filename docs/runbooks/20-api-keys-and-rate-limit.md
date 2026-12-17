# Runbook: API keys and the API rate limit

## What and when

An org admin creates API keys (`apikey.create`) so scripts and agents can call the REST API, `/api/mcp` and `/api/a2a` with `Authorization: Bearer wsk_…`. All of an org's keys together may make `apiRateLimitPerMinute` requests a minute (default 60); over that, calls get `429 RATE_LIMITED`. People signed in to the web app are never counted.

## Code path

1. `src/pages/api/orgs/[orgId]/api-keys/index.ts` → `src/lib/modules/api-key/api-key.service.ts`: create, list and revoke keys (stored as a SHA-256 hash).
2. `src/lib/middleware/auth.ts` `requireAuth`: a bearer key must be active and unexpired, and its org not suspended. Then `enforceApiRateLimit` (`src/lib/modules/api-key/api-rate-limit.ts`) counts the request.
3. The count is one `$inc` on the org's document for the current minute, shared by every web replica. A request authenticates up to three times (suspension guard, benchmarks guard, route), so the first decision is kept in the request context (`src/lib/request-context.ts`) and the request counts once.
4. `src/middleware.ts` adds `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (Unix seconds) to every API-key response; a 429 also carries `Retry-After`.
5. Access checks after that (org match, `enableApiAccess`, key permission, audit) are in [external agent access](../02-architecture/06-external-agent-access.md).

## Data

| Collection or key | Read or written | Notes |
| --- | --- | --- |
| `apiKeys` | Read | `hashedKey`, `status`, `expiresAt`, `organizationId` |
| `apiRateLimits` | Written | `_id: "<orgId>:<minute start ms>"`, `count`; a TTL index removes each a minute after its window (migration 047) |
| `systemConfig` `apiRateLimitPerMinute` | Read | Org override, else the plan (`tier`), else global; 60 if none |

## Settings

- **Change an org's limit:** Admin → Tenants → the org → Operational → Rate limit. It applies within 30 s: each web process caches an org's limit that long.
- Windows are fixed minutes, so a client can make up to twice the limit across the turn of a minute.
- If the count can't be read (database error), the request goes through and `API rate limit check failed` is logged at error level.

## Test it

- Unit: `npx vitest run src/test/middleware/api-rate-limit.test.ts src/test/middleware/machine-access.test.ts`
- Manual (local): create a key in Settings → Integrations → API keys, then send 61 requests in one minute: `curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $KEY" "http://localhost:4321/api/orgs/<orgId>/quick-compare?projectId=<projectId>"`. The 61st answers `429`; `curl -D -` shows the headers.

## Debug it

- `db.apiRateLimits.find({_id: /^<orgId>:/})` shows this minute's count.
- `db.systemConfig.find({key: "apiRateLimitPerMinute"})` shows the overrides in force.
- Search the logs for `API rate limit check failed`.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| A client gets `429 RATE_LIMITED` | The org's keys together passed the limit this minute | Wait for `Retry-After`; slow the client, or raise the org's limit |
| A new limit isn't used yet | Each web process caches the limit for 30 s | Wait 30 s |
| No `X-RateLimit-*` headers | The call used a browser session, not a key, or the count failed open | Expected for sessions; for keys see the log line above |
| `401` before any count | Unknown, revoked or expired key | Create a new key |

## Undo

Remove an org's override in Admin → Tenants to go back to its plan's limit. Counts disappear by themselves within two minutes.
