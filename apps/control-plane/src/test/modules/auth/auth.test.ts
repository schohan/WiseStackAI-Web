import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { setupTestDb, teardownTestDb, clearTestDb, getTestDb } from "../../helpers/mongodb.js";
import {
  AUTH_COLLECTIONS,
  type UserDocument,
  type SessionDocument,
  type AccountDocument,
  type VerificationDocument,
} from "../../../lib/modules/auth/auth.schema.js";
import type { IEmailVerificationService } from "../../../lib/shared/email/email-verification.interface.js";
import {
  MockEmailVerificationService,
  mockEmailVerificationService,
} from "../../../lib/shared/email/mock-email-verification.service.js";

let db: Db;

function createTestAuth() {
  return betterAuth({
    baseURL: "http://localhost:4321",
    secret: "test-secret-for-vitest-only",
    database: mongodbAdapter(db, { usePlural: true }),
    emailAndPassword: {
      enabled: true,
    },
  });
}

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

// ── Auth schema constants ────────────────────────────────────────────

describe("AUTH_COLLECTIONS constants", () => {
  it("should map 'users' to Better Auth's 'user' collection", () => {
    expect(AUTH_COLLECTIONS.users).toBe("users");
  });

  it("should map 'sessions' to Better Auth's 'sessions' collection", () => {
    expect(AUTH_COLLECTIONS.sessions).toBe("sessions");
  });

  it("should map 'accounts' to Better Auth's 'account' collection", () => {
    expect(AUTH_COLLECTIONS.accounts).toBe("accounts");
  });

  it("should map 'verifications' to Better Auth's 'verifications' collection", () => {
    expect(AUTH_COLLECTIONS.verifications).toBe("verifications");
  });

  it("should have exactly 4 collection mappings", () => {
    expect(Object.keys(AUTH_COLLECTIONS)).toHaveLength(4);
  });
});

// ── Auth server: email/password sign-up ──────────────────────────────

describe("email/password sign-up via auth.api", () => {
  it("should create a user document in the user collection", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "test@example.com",
        password: "TestPass!123",
        name: "Test User",
      },
    });

    const user = await db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ email: "test@example.com" });

    expect(user).not.toBeNull();
    expect(user!.name).toBe("Test User");
    expect(user!.email).toBe("test@example.com");
  });

  it("should create a credential account linked to the user", async () => {
    const auth = createTestAuth();

    const result = await auth.api.signUpEmail({
      body: {
        email: "test@example.com",
        password: "TestPass!123",
        name: "Test User",
      },
    });

    const account = await db
      .collection(AUTH_COLLECTIONS.accounts)
      .findOne({ providerId: "credential" });

    expect(account).not.toBeNull();
    expect(account!.userId).toBeDefined();
    expect(account!.password).toBeDefined();
    expect(account!.password).not.toBe("TestPass!123");
  });

  it("should return user data on successful sign-up", async () => {
    const auth = createTestAuth();

    const result = await auth.api.signUpEmail({
      body: {
        email: "test@example.com",
        password: "TestPass!123",
        name: "Test User",
      },
    });

    expect(result.user).toBeDefined();
    expect(result.user.email).toBe("test@example.com");
    expect(result.user.name).toBe("Test User");
    expect(result.user.id).toBeDefined();
  });

  it("should create a session document in the session collection", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "test@example.com",
        password: "TestPass!123",
        name: "Test User",
      },
    });

    const sessions = await db
      .collection(AUTH_COLLECTIONS.sessions)
      .find({})
      .toArray();

    expect(sessions.length).toBeGreaterThanOrEqual(1);
    expect(sessions[0].userId).toBeDefined();
    expect(sessions[0].expiresAt).toBeDefined();
  });

  it("should reject duplicate email registration", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "dup@example.com",
        password: "TestPass!123",
        name: "First User",
      },
    });

    const secondAttempt = auth.api.signUpEmail({
      body: {
        email: "dup@example.com",
        password: "AnotherPass!456",
        name: "Second User",
      },
    });

    await expect(secondAttempt).rejects.toThrow();
  });
});

// ── Auth server: email/password sign-in ──────────────────────────────

describe("email/password sign-in via auth.api", () => {
  const TEST_EMAIL = "signin@example.com";
  const TEST_PASSWORD = "SecurePass!456";

  beforeEach(async () => {
    const auth = createTestAuth();
    await auth.api.signUpEmail({
      body: {
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
        name: "Sign In User",
      },
    });
  });

  it("should return user data for valid credentials", async () => {
    const auth = createTestAuth();

    const result = await auth.api.signInEmail({
      body: {
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      },
    });

    expect(result.user).toBeDefined();
    expect(result.user.email).toBe(TEST_EMAIL);
    expect(result.user.id).toBeDefined();
  });

  it("should create a new session document in the database on sign-in", async () => {
    const auth = createTestAuth();

    const sessionsBefore = await db
      .collection(AUTH_COLLECTIONS.sessions)
      .countDocuments();

    await auth.api.signInEmail({
      body: {
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      },
    });

    const sessionsAfter = await db
      .collection(AUTH_COLLECTIONS.sessions)
      .countDocuments();

    expect(sessionsAfter).toBeGreaterThan(sessionsBefore);
  });

  it("should reject invalid password", async () => {
    const auth = createTestAuth();

    const result = auth.api.signInEmail({
      body: {
        email: TEST_EMAIL,
        password: "WrongPassword!999",
      },
    });

    await expect(result).rejects.toThrow();
  });

  it("should reject non-existent email", async () => {
    const auth = createTestAuth();

    const result = auth.api.signInEmail({
      body: {
        email: "nonexistent@example.com",
        password: TEST_PASSWORD,
      },
    });

    await expect(result).rejects.toThrow();
  });
});

// ── Auth server: session retrieval ───────────────────────────────────

describe("session management via auth.api", () => {
  function extractSessionCookie(response: Response): string {
    const setCookie = response.headers.getSetCookie?.() ?? [];
    for (const cookie of setCookie) {
      const match = cookie.match(/better-auth\.session_token=([^;]+)/);
      if (match) return match[1];
    }
    const fallback = response.headers.get("set-cookie") ?? "";
    const match = fallback.match(/better-auth\.session_token=([^;]+)/);
    return match?.[1] ?? "";
  }

  it("should retrieve a valid session using getSession with cookie from sign-up response", async () => {
    const auth = createTestAuth();

    const response = await auth.api.signUpEmail({
      body: {
        email: "session@example.com",
        password: "SessionPass!789",
        name: "Session User",
      },
      asResponse: true,
    });

    const token = extractSessionCookie(response);
    expect(token).not.toBe("");

    const session = await auth.api.getSession({
      headers: new Headers({
        cookie: `better-auth.session_token=${token}`,
      }),
    });

    expect(session).not.toBeNull();
    expect(session!.user).toBeDefined();
    expect(session!.user.email).toBe("session@example.com");
    expect(session!.session).toBeDefined();
  });

  it("should retrieve a valid session using cookie from sign-in response", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "session-signin@example.com",
        password: "SessionPass!789",
        name: "Session Sign-In User",
      },
    });

    const signInResponse = await auth.api.signInEmail({
      body: {
        email: "session-signin@example.com",
        password: "SessionPass!789",
      },
      asResponse: true,
    });

    const token = extractSessionCookie(signInResponse);
    expect(token).not.toBe("");

    const session = await auth.api.getSession({
      headers: new Headers({
        cookie: `better-auth.session_token=${token}`,
      }),
    });

    expect(session).not.toBeNull();
    expect(session!.user.email).toBe("session-signin@example.com");
  });

  it("should return null for an invalid/missing session token", async () => {
    const auth = createTestAuth();

    const session = await auth.api.getSession({
      headers: new Headers({
        cookie: "better-auth.session_token=invalid-token-abc123",
      }),
    });

    expect(session).toBeNull();
  });

  it("should return null when no cookie is provided", async () => {
    const auth = createTestAuth();

    const session = await auth.api.getSession({
      headers: new Headers(),
    });

    expect(session).toBeNull();
  });
});

// ── Auth server: user collection structure ───────────────────────────

describe("Better Auth user document structure", () => {
  it("should store user fields matching UserDocument interface", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "structure@example.com",
        password: "StructPass!123",
        name: "Structure Test",
      },
    });

    const user = await db
      .collection(AUTH_COLLECTIONS.users)
      .findOne({ email: "structure@example.com" });

    expect(user).not.toBeNull();

    expect(user!._id).toBeDefined();
    expect(typeof user!.email).toBe("string");
    expect(typeof user!.name).toBe("string");
    expect(user!.createdAt).toBeDefined();
    expect(user!.updatedAt).toBeDefined();
  });

  it("should store account fields matching AccountDocument interface", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "accstruct@example.com",
        password: "AcctPass!123",
        name: "Account Structure",
      },
    });

    const account = await db
      .collection(AUTH_COLLECTIONS.accounts)
      .findOne({ providerId: "credential" });

    expect(account).not.toBeNull();

    expect(account!._id).toBeDefined();
    expect(account!.userId).toBeDefined();
    expect(account!.providerId).toBe("credential");
    expect(account!.accountId).toBeDefined();
    expect(account!.password).toBeDefined();
    expect(account!.createdAt).toBeDefined();
    expect(account!.updatedAt).toBeDefined();
  });

  it("should store session fields matching SessionDocument interface", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "sessstruct@example.com",
        password: "SessPass!123",
        name: "Session Structure",
      },
    });

    const session = await db
      .collection(AUTH_COLLECTIONS.sessions)
      .findOne({});

    expect(session).not.toBeNull();

    expect(session!._id).toBeDefined();
    expect(session!.userId).toBeDefined();
    expect(session!.token).toBeDefined();
    expect(typeof session!.token).toBe("string");
    expect(session!.expiresAt).toBeDefined();
    expect(session!.createdAt).toBeDefined();
    expect(session!.updatedAt).toBeDefined();
  });
});

// ── Auth server: handler exists ──────────────────────────────────────

describe("auth instance configuration", () => {
  it("should expose a handler function for catch-all routes", () => {
    const auth = createTestAuth();
    expect(typeof auth.handler).toBe("function");
  });

  it("should expose the api object with signUpEmail", () => {
    const auth = createTestAuth();
    expect(typeof auth.api.signUpEmail).toBe("function");
  });

  it("should expose the api object with signInEmail", () => {
    const auth = createTestAuth();
    expect(typeof auth.api.signInEmail).toBe("function");
  });

  it("should expose the api object with getSession", () => {
    const auth = createTestAuth();
    expect(typeof auth.api.getSession).toBe("function");
  });
});

// ── Multiple user isolation ──────────────────────────────────────────

describe("multi-user isolation", () => {
  it("should keep separate sessions for different users", async () => {
    const auth = createTestAuth();

    function extractSessionCookie(response: Response): string {
      const setCookie = response.headers.getSetCookie?.() ?? [];
      for (const cookie of setCookie) {
        const match = cookie.match(/better-auth\.session_token=([^;]+)/);
        if (match) return match[1];
      }
      const fallback = response.headers.get("set-cookie") ?? "";
      const match = fallback.match(/better-auth\.session_token=([^;]+)/);
      return match?.[1] ?? "";
    }

    const resp1 = await auth.api.signUpEmail({
      body: {
        email: "user1@example.com",
        password: "User1Pass!123",
        name: "User One",
      },
      asResponse: true,
    });

    const resp2 = await auth.api.signUpEmail({
      body: {
        email: "user2@example.com",
        password: "User2Pass!456",
        name: "User Two",
      },
      asResponse: true,
    });

    const token1 = extractSessionCookie(resp1);
    const token2 = extractSessionCookie(resp2);

    expect(token1).not.toBe("");
    expect(token2).not.toBe("");
    expect(token1).not.toBe(token2);

    const session1 = await auth.api.getSession({
      headers: new Headers({
        cookie: `better-auth.session_token=${token1}`,
      }),
    });

    const session2 = await auth.api.getSession({
      headers: new Headers({
        cookie: `better-auth.session_token=${token2}`,
      }),
    });

    expect(session1).not.toBeNull();
    expect(session2).not.toBeNull();
    expect(session1!.user.email).toBe("user1@example.com");
    expect(session2!.user.email).toBe("user2@example.com");
    expect(session1!.session.id).not.toBe(session2!.session.id);
  });

  it("should create separate accounts per user in the database", async () => {
    const auth = createTestAuth();

    await auth.api.signUpEmail({
      body: {
        email: "a@example.com",
        password: "APass!123",
        name: "User A",
      },
    });

    await auth.api.signUpEmail({
      body: {
        email: "b@example.com",
        password: "BPass!456",
        name: "User B",
      },
    });

    const users = await db
      .collection(AUTH_COLLECTIONS.users)
      .find({})
      .toArray();
    const accounts = await db
      .collection(AUTH_COLLECTIONS.accounts)
      .find({})
      .toArray();

    expect(users).toHaveLength(2);
    expect(accounts).toHaveLength(2);
  });
});

// ── Email verification (MockEmailVerificationService) ──────────────────

describe("MockEmailVerificationService", () => {
  it("should implement IEmailVerificationService", () => {
    const service: IEmailVerificationService = new MockEmailVerificationService();
    expect(service).toBeDefined();
    expect(typeof service.sendVerificationEmail).toBe("function");
  });

  it("should resolve sendVerificationEmail without throwing", async () => {
    const service = new MockEmailVerificationService();
    await expect(
      service.sendVerificationEmail({
        user: { id: "u1", email: "u@example.com", name: "User" },
        url: "https://example.com/verify?token=abc",
        token: "abc",
      }),
    ).resolves.toBeUndefined();
  });

  it("should accept optional request parameter", async () => {
    const service = new MockEmailVerificationService();
    const request = new Request("https://example.com");
    await expect(
      service.sendVerificationEmail(
        {
          user: { id: "u1", email: "u@example.com", name: "User" },
          url: "https://example.com/verify",
          token: "tok",
        },
        request,
      ),
    ).resolves.toBeUndefined();
  });

  it("should expose singleton mockEmailVerificationService", () => {
    expect(mockEmailVerificationService).toBeInstanceOf(MockEmailVerificationService);
    expect(typeof mockEmailVerificationService.sendVerificationEmail).toBe("function");
  });
});
