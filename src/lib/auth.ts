import { betterAuth } from "better-auth";
import { getMongoDb, getMongoClient } from "./db-config";
import { mongodbAdapter } from "better-auth/adapters/mongodb";

let authInstance: ReturnType<typeof betterAuth> | null = null;

export function getAuth(): ReturnType<typeof betterAuth> {
  if (authInstance) return authInstance;

  const db = getMongoDb();
  const client = getMongoClient();

  const socialProviders: Record<string, { clientId: string; clientSecret: string }> = {};

  const googleId = import.meta.env.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID;
  const googleSecret = import.meta.env.GOOGLE_CLIENT_SECRET ?? process.env.GOOGLE_CLIENT_SECRET;
  if (googleId && googleSecret) {
    socialProviders.google = { clientId: googleId, clientSecret: googleSecret };
  }

  const githubId = import.meta.env.GITHUB_CLIENT_ID ?? process.env.GITHUB_CLIENT_ID;
  const githubSecret = import.meta.env.GITHUB_CLIENT_SECRET ?? process.env.GITHUB_CLIENT_SECRET;
  if (githubId && githubSecret) {
    socialProviders.github = { clientId: githubId, clientSecret: githubSecret };
  }

  const twitterId = import.meta.env.X_CLIENT_ID ?? process.env.X_CLIENT_ID;
  const twitterSecret = import.meta.env.X_CLIENT_SECRET ?? process.env.X_CLIENT_SECRET;
  if (twitterId && twitterSecret) {
    socialProviders.twitter = { clientId: twitterId, clientSecret: twitterSecret };
  }

  authInstance = betterAuth({
    baseURL: import.meta.env.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:4321",
    secret: import.meta.env.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET ?? "change-this-in-production",
    database: mongodbAdapter(db, { client }),
    emailAndPassword: {
      enabled: true,
    },
    socialProviders:
      Object.keys(socialProviders).length > 0 ? socialProviders : undefined,
  });

  return authInstance;
}
