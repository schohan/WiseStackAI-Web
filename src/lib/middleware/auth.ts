import { enforceApiRateLimit } from "../modules/api-key/api-rate-limit";
import { createHash } from "node:crypto";
import { getAuth } from "../auth";
import { getMongoDb } from "../db-config";
import { bindApiKeySession, bindRequestIdentity } from "../request-context";
import { ApiKeyAuthRepository } from "../modules/api-key/api-key.repository";
import { isOrgSuspended, orgSuspendedResponse } from "../modules/organization/org-suspension";
import {
  API_KEY_PREFIX,
  type ApiKeyDocument,
} from "../modules/api-key/api-key.schema";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSessionData {
  id: string;
  userId: string;
  expiresAt: Date;
  token: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSession {
  session: AuthSessionData;
  user: AuthUser;
}

export interface ApiKeyAuthSession extends AuthSession {
  apiKey: {
    id: string;
    organizationId: string;
    permissions: string[];
    scope: string;
  };
}

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7);
}

/** A key of a suspended organization is refused with ORG_SUSPENDED rather than treated as unknown. */
async function authenticateWithApiKey(
  token: string,
): Promise<ApiKeyAuthSession | Response | null> {
  if (!token.startsWith(API_KEY_PREFIX)) return null;

  const hashed = createHash("sha256").update(token).digest("hex");
  const db = getMongoDb();
  const repo = new ApiKeyAuthRepository(db);
  const keyDoc = await repo.findByHashedKey(hashed);

  if (!keyDoc) return null;
  if (keyDoc.status !== "active") return null;
  if (keyDoc.expiresAt && keyDoc.expiresAt <= new Date()) return null;
  if (await isOrgSuspended(db, keyDoc.organizationId)) return orgSuspendedResponse();
  const limited = await enforceApiRateLimit(db, keyDoc.organizationId);
  if (limited) return limited;

  await repo.updateLastUsed(keyDoc._id);
  bindRequestIdentity({ userId: keyDoc.createdBy.toString(), orgId: keyDoc.organizationId.toString() });

  return {
    session: {
      id: `apikey_${keyDoc._id.toString()}`,
      userId: keyDoc.createdBy.toString(),
      expiresAt: keyDoc.expiresAt ?? new Date(Date.now() + 86400000),
      token: keyDoc.prefix,
      createdAt: keyDoc.createdAt,
      updatedAt: keyDoc.createdAt,
    },
    user: {
      id: keyDoc.createdBy.toString(),
      email: "",
      name: `API Key (${keyDoc.label})`,
      emailVerified: true,
      createdAt: keyDoc.createdAt,
      updatedAt: keyDoc.createdAt,
    },
    apiKey: {
      id: keyDoc._id.toString(),
      organizationId: keyDoc.organizationId.toString(),
      permissions: keyDoc.permissions,
      scope: keyDoc.scope,
    },
  };
}

export async function requireAuth(
  request: Request,
): Promise<AuthSession | Response> {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });

    if (session) {
      const user = session.user as AuthUser & { deletedAt?: Date };
      if (user?.deletedAt) {
        return errorResponse(
          "Your account has been deleted. Restore it from the dashboard or sign up again to create a new account.",
          "ACCOUNT_DELETED",
          401,
        );
      }
      bindApiKeySession(undefined);
      bindRequestIdentity({ userId: user.id });
      return session as unknown as AuthSession;
    }
  } catch {
    // Session auth failed — fall through to API key check
  }

  const token = extractBearerToken(request);
  if (token) {
    const apiKeySession = await authenticateWithApiKey(token);
    if (apiKeySession instanceof Response) return apiKeySession;
    if (apiKeySession) {
      bindApiKeySession(apiKeySession);
      return apiKeySession;
    }
  }

  return errorResponse("Unauthorized", "AUTH_REQUIRED", 401);
}

export async function optionalAuth(
  request: Request,
): Promise<AuthSession | null> {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (session) {
      bindRequestIdentity({ userId: session.user.id });
      return session as unknown as AuthSession;
    }
  } catch {
    // Session auth failed — fall through to API key check
  }

  const token = extractBearerToken(request);
  if (token) {
    const apiKeySession = await authenticateWithApiKey(token);
    // A suspended organization's key counts as no sign-in here.
    return apiKeySession instanceof Response ? null : apiKeySession;
  }

  return null;
}

export function isApiKeyAuth(
  session: AuthSession,
): session is ApiKeyAuthSession {
  return "apiKey" in session;
}
