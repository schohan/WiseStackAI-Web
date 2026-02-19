import { authClient } from "./auth-client";

interface SessionUser {
  id: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface Session {
  id: string;
  userId: string;
  expiresAt: Date;
  token: string;
}

interface AuthState {
  user: SessionUser | null;
  session: Session | null;
  isPending: boolean;
  error: Error | null;
}

let authState = $state<AuthState>({
  user: null,
  session: null,
  isPending: true,
  error: null,
});

let initialized = false;

async function fetchSession(): Promise<void> {
  authState.isPending = true;
  authState.error = null;

  try {
    const response = await authClient.getSession();

    if (response.data) {
      authState.user = response.data.user as SessionUser;
      authState.session = response.data.session as Session;
    } else {
      authState.user = null;
      authState.session = null;
    }
  } catch (err) {
    authState.error = err instanceof Error ? err : new Error(String(err));
    authState.user = null;
    authState.session = null;
  } finally {
    authState.isPending = false;
  }
}

export function initAuthState(): void {
  if (initialized) return;
  initialized = true;
  fetchSession();
}

export function refreshAuthState(): void {
  fetchSession();
}

export function isAuthenticated(): boolean {
  return authState.user !== null && authState.session !== null;
}

export function getAuthState(): AuthState {
  return authState;
}

export function getUser(): SessionUser | null {
  return authState.user;
}

export function getSession(): Session | null {
  return authState.session;
}
