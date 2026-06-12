export {
  requireAuth,
  optionalAuth,
  isApiKeyAuth,
  type AuthSession,
  type AuthUser,
  type AuthSessionData,
  type ApiKeyAuthSession,
} from "./auth";

export {
  requirePermission,
  requireAnyPermission,
  requireSuperadmin,
  requireSuperadminOrNotFound,
  requireOrgAdmin,
  getSuperadminUserIds,
  type MembershipDoc,
} from "./rbac";

export { resolveTenantContext } from "./tenant-context";

export { resolveTeamIdForRequest, requireActiveTeamId } from "./active-team";

export { parseUserId, parseObjectId } from "./ids";

export {
  checkRateLimit,
  resetRateLimits,
  type RateLimitOptions,
} from "./rate-limiter";

export { logAudit } from "./audit";
