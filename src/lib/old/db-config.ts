/**
 * Database configuration for all environments
 * Uses MongoDB for development, test, staging, and production
 */

import { MongoClient, type Db } from "mongodb";
import { mongodbAdapter } from "better-auth/adapters/mongodb";

interface DatabaseConfig {
  provider: "mongodb";
  url: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
}

/**
 * Get database configuration from environment variables
 * Defaults to local MongoDB (localhost:27017) for development
 */
export function getDatabaseConfig(): DatabaseConfig {
  const env = import.meta.env;

  // If a full database URL is provided, use it
  if (env.DATABASE_URL) {
    // Extract database name from URL if present
    try {
      const urlObj = new URL(env.DATABASE_URL);
      const database = urlObj.pathname.slice(1) || env.DATABASE_NAME || "aistackpilot";
      
      return {
        provider: "mongodb",
        url: env.DATABASE_URL,
        database,
      };
    } catch {
      // If URL parsing fails, use as-is (might be SRV format)
      return {
        provider: "mongodb",
        url: env.DATABASE_URL,
        database: env.DATABASE_NAME || "aistackpilot",
      };
    }
  }

  // MongoDB configuration (default for all environments)
  // Development defaults to localhost:27017
  const host = env.DATABASE_HOST || "localhost";
  const port = parseInt(env.DATABASE_PORT || "27017", 10);
  const database = env.DATABASE_NAME || "aistackpilot";
  const username = env.DATABASE_USER || "";
  const password = env.DATABASE_PASSWORD || "";

  // Build MongoDB connection URL
  // Support both standard and SRV connection strings
  let url: string;
  
  if (username && password) {
    url = `mongodb://${username}:${password}@${host}:${port}/${database}`;
  } else {
    url = `mongodb://${host}:${port}/${database}`;
  }
  
  // Add authentication database if provided
  if (env.DATABASE_AUTH_SOURCE) {
    url += `?authSource=${env.DATABASE_AUTH_SOURCE}`;
  }

  return {
    provider: "mongodb",
    url,
    host,
    port,
    database,
    username,
    password,
  };
}

// Lazy initialization of MongoDB client to avoid connection during build
let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;

/**
 * Get MongoDB client instance (lazy initialization)
 */
function getMongoClient(): MongoClient {
  if (!mongoClient) {
    const config = getDatabaseConfig();
    mongoClient = new MongoClient(config.url);
  }
  return mongoClient;
}

/**
 * Get MongoDB database instance (lazy initialization)
 */
function getMongoDb(): Db {
  if (!mongoDb) {
    const config = getDatabaseConfig();
    const client = getMongoClient();
    mongoDb = client.db(config.database || "aistackpilot");
  }
  return mongoDb;
}

/**
 * Get the database adapter for better-auth
 * Returns MongoDB adapter wrapped with mongodbAdapter
 */
export function getBetterAuthDatabaseAdapter() {
  const db = getMongoDb();
  
  // Better-auth requires mongodbAdapter wrapper for MongoDB
  return mongodbAdapter(db);
}

