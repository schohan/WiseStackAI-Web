import { getAuth } from "../auth";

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

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function requireAuth(
  request: Request,
): Promise<AuthSession | Response> {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });

    if (!session) {
      return errorResponse("Unauthorized", "AUTH_REQUIRED", 401);
    }

    return session as unknown as AuthSession;
  } catch {
    return errorResponse("Unauthorized", "AUTH_REQUIRED", 401);
  }
}

export async function optionalAuth(
  request: Request,
): Promise<AuthSession | null> {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    return (session as unknown as AuthSession) ?? null;
  } catch {
    return null;
  }
}
