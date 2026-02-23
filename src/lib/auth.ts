import { betterAuth } from "better-auth";
import { getMongoDb, getMongoClient } from "./db-config";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { auth as authConfig, isProduction } from "./config";

/** Origins allowed for cross-origin auth (CORS + CSRF). From BETTER_AUTH_URL + BETTER_AUTH_TRUSTED_ORIGINS. */
export function getTrustedOrigins(): string[] {
  return [...authConfig.trustedOrigins];
}

let authInstance: ReturnType<typeof betterAuth> | null = null;

/**
 * MongoDB transactions require a replica set or mongos. We enable them only
 * in production (where a replica set is expected). In dev we omit the client
 * so auth works on standalone MongoDB.
 * @see https://www.better-auth.com/docs/adapters/mongo
 */
export function getAuth(): ReturnType<typeof betterAuth> {
  if (authInstance) return authInstance;

  const db = getMongoDb();
  const client = getMongoClient();

  authInstance = betterAuth({
    baseURL: authConfig.baseURL,
    secret: authConfig.secret,
    trustedOrigins: getTrustedOrigins(),
    database: mongodbAdapter(db, {
      ...(isProduction ? { client } : {}),
      usePlural: true,
    }),
    emailAndPassword: {
      enabled: true,
    },
    socialProviders:
      Object.keys(authConfig.socialProviders).length > 0 ? authConfig.socialProviders : undefined,
  });

  return authInstance;
}
