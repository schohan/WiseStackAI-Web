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

/** Minimal user fields passed from SSR into marketing nav. */
export interface NavAuthUser {
  id: string;
  email: string;
  name: string;
  image: string | null;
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
let serverSeeded = false;

function navUserToSessionUser(user: NavAuthUser): SessionUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    emailVerified: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

/** Apply session from Astro SSR so nav CTAs render in the initial HTML. */
export function seedAuthStateFromServer(user: NavAuthUser | null): void {
  serverSeeded = true;
  if (user) {
    const sessionUser = navUserToSessionUser(user);
    authState.user = sessionUser;
    authState.session = {
      id: "ssr",
      userId: user.id,
      expiresAt: new Date(Date.now() + 86_400_000),
      token: "",
    };
  } else {
    authState.user = null;
    authState.session = null;
  }
  authState.isPending = false;
  authState.error = null;
}

async function fetchSession(options?: { silent?: boolean }): Promise<void> {
  if (!options?.silent) {
    authState.isPending = true;
  }
  authState.error = null;

  try {
    const response = await authClient.getSession();

    if (response.data) {
      authState.user = response.data.user as SessionUser;
      authState.session = response.data.session as Session;
    } else if (!options?.silent) {
      authState.user = null;
      authState.session = null;
    }
  } catch (err) {
    authState.error = err instanceof Error ? err : new Error(String(err));
    if (!options?.silent) {
      authState.user = null;
      authState.session = null;
    }
  } finally {
    authState.isPending = false;
  }
}

export function initAuthState(): void {
  if (initialized) return;
  initialized = true;
  void fetchSession(serverSeeded ? { silent: true } : undefined);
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
