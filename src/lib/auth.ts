import { betterAuth } from "better-auth";
import { getMongoDb, getMongoClient, isDatabaseReachable } from "./db-config";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { auth as authConfig, isProduction } from "./config";
import { mockEmailVerificationService } from "./shared/email/mock-email-verification.service";
import { sendPasswordResetLinkEmail } from "./shared/email/password-email";
import { notifyPasswordResetComplete } from "./modules/auth/password.service";
import { logger } from "./shared/logger";
import { bindRequestIdentity } from "./request-context";
import { topOffAtLogin } from "./features/billing/workflows/accounts/auto-top-off-login";
import { enforcePendingInviteOnSignup } from "./modules/invites/signup-guard";

/** Origins allowed for cross-origin auth (CORS + CSRF). From BETTER_AUTH_URL + BETTER_AUTH_TRUSTED_ORIGINS. */
export function getTrustedOrigins(): string[] {
  return [...authConfig.trustedOrigins];
}

let authInstance: ReturnType<typeof betterAuth> | null = null;

/** Clears cached Better Auth instance after MongoDB client reconnect. */
export function resetAuthInstance(): void {
  authInstance = null;
}

/**
 * The adapter gets the client, which turns on transactions for sign-up and other multi-write auth
 * steps. They need a replica set or mongos: db-config refuses a standalone server at connect.
 * @see https://www.better-auth.com/docs/adapters/mongo
 */
export function getAuth(): ReturnType<typeof betterAuth> {
  if (authInstance) return authInstance;

  if (isProduction && authConfig.secret === "change-this-in-production") {
    throw new Error(
      "BETTER_AUTH_SECRET must be set to a secure value in production. Do not use the default.",
    );
  }

  const db = getMongoDb();
  const client = getMongoClient();

  authInstance = betterAuth({
    baseURL: authConfig.baseURL,
    secret: authConfig.secret,
    trustedOrigins: getTrustedOrigins(),
    database: mongodbAdapter(db, {
      client,
      usePlural: true,
    }),
    // Sign-in rate limits are counted in MongoDB (collection `rateLimits`), so every web replica
    // shares one count. The default, memory, would give each replica its own.
    rateLimit: { storage: "database" },
    databaseHooks: {
      session: {
        create: {
          // Sign-in and sign-up requests start with nobody signed in, so name them in the logs here.
          after: async (session) => {
            bindRequestIdentity({ userId: session.userId });
            await topOffAtLogin(db, session.userId);
          },
        },
      },
      user: {
        create: {
          before: async (user, context) => {
            await enforcePendingInviteOnSignup(
              db,
              typeof user.email === "string" ? user.email : "",
              context,
            );
          },
        },
      },
    },
    user: {
      additionalFields: {
        timezone: { type: "string", required: false },
        locale: { type: "string", required: false },
        deletedAt: { type: "date", required: false },
        /** system | light | dark. Missing means system. */
        theme: { type: "string", required: false, input: true },
      },
    },
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendPasswordResetLinkEmail({ to: user.email, resetUrl: url });
      },
      onPasswordReset: async ({ user }, request) => {
        await notifyPasswordResetComplete(
          getMongoDb(),
          { id: user.id, email: user.email },
          request?.headers ?? new Headers(),
        );
      },
    },
    emailVerification: {
      sendVerificationEmail: async (data, request) => {
        await mockEmailVerificationService.sendVerificationEmail(
          { user: data.user, url: data.url, token: data.token },
          request,
        );
      },
      // sendOnSignUp: false — keep disabled until real email service is wired
    },
    socialProviders:
      Object.keys(authConfig.socialProviders).length > 0 ? authConfig.socialProviders : undefined,
  });

  return authInstance;
}

/**
 * Who is visiting a page that also works signed out. Null when nobody is signed in, and when the
 * database can't say, so public pages stay up without it.
 */
export async function getVisitorSession(headers: Headers) {
  if (!headers.get("cookie")?.includes("session_token")) return null;
  try {
    if (!(await isDatabaseReachable(1_000))) return null;
    return await getAuth().api.getSession({ headers });
  } catch (err) {
    logger.warn({ err }, "could not read the visitor's session");
    return null;
  }
}
