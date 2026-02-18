import { betterAuth } from "better-auth";
import { getBetterAuthDatabaseAdapter } from "./db-config";

// Lazy initialization to avoid database connection during build
let authInstance: ReturnType<typeof betterAuth> | null = null;

// Export the getter function for lazy initialization
export function getAuth() {
  if (!authInstance) {
    try {
      const dbConfig = getBetterAuthDatabaseAdapter();
      
      // Build social providers configuration
      // Only include providers that have both clientId and clientSecret
      const socialProvidersConfig: Record<string, { clientId: string; clientSecret: string }> = {};
      
      if (import.meta.env.GOOGLE_CLIENT_ID && import.meta.env.GOOGLE_CLIENT_SECRET) {
        socialProvidersConfig.google = {
          clientId: import.meta.env.GOOGLE_CLIENT_ID,
          clientSecret: import.meta.env.GOOGLE_CLIENT_SECRET,
        };
      }
      
      if (import.meta.env.GITHUB_CLIENT_ID && import.meta.env.GITHUB_CLIENT_SECRET) {
        socialProvidersConfig.github = {
          clientId: import.meta.env.GITHUB_CLIENT_ID,
          clientSecret: import.meta.env.GITHUB_CLIENT_SECRET,
        };
      }
      
      // Note: better-auth uses 'twitter' not 'x' for X/Twitter
      if (import.meta.env.X_CLIENT_ID && import.meta.env.X_CLIENT_SECRET) {
        socialProvidersConfig.twitter = {
          clientId: import.meta.env.X_CLIENT_ID,
          clientSecret: import.meta.env.X_CLIENT_SECRET,
        };
      }
      
      const authConfig: any = {
        // Database configuration - loaded from environment variables
        // See src/lib/db-config.ts for configuration details
        // Uses MongoDB for all environments (defaults to localhost:27017 for development)
        database: dbConfig,
        // Enable email/password authentication
        emailAndPassword: {
          enabled: true,
        },
        // Base URL for callbacks
        baseURL: import.meta.env.BETTER_AUTH_URL || "http://localhost:4321",
        // API path prefix
        basePath: "/api/auth",
        // Secret for signing tokens (required for production)
        secret: import.meta.env.BETTER_AUTH_SECRET || "change-this-in-production",
      };
      
      // Only add socialProviders if we have at least one configured
      if (Object.keys(socialProvidersConfig).length > 0) {
        authConfig.socialProviders = socialProvidersConfig;
      }
      
      authInstance = betterAuth(authConfig);
    } catch (error) {
      // If database initialization fails (e.g., during build), throw a more helpful error
      throw new Error(`Failed to initialize auth: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return authInstance;
}

