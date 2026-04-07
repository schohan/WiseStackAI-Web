import { MongoClient, type Db } from "mongodb";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { databaseEnv } from "./config";

interface DatabaseConfig {
  provider: "mongodb";
  url: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
}

let cachedDatabaseConfig: DatabaseConfig | null = null;

function buildDatabaseConfig(): DatabaseConfig {
  const env = databaseEnv;

  if (env.DATABASE_URL) {
    try {
      const urlObj = new URL(env.DATABASE_URL);
      const database =
        urlObj.pathname.slice(1) || env.DATABASE_NAME || "wisestackai";

      return {
        provider: "mongodb",
        url: env.DATABASE_URL,
        database,
      };
    } catch {
      return {
        provider: "mongodb",
        url: env.DATABASE_URL,
        database: env.DATABASE_NAME || "wisestackai",
      };
    }
  }

  const host = env.DATABASE_HOST || "";
  const port = parseInt(env.DATABASE_PORT || "27017", 10);
  const database = env.DATABASE_NAME || "";
  const username = env.DATABASE_USER || "";
  const password = env.DATABASE_PASSWORD || "";

  console.log("Using Database:  ", database);

  let url: string;

  if (username && password) {
    url = `mongodb://${username}:${password}@${host}:${port}/${database}`;
  } else {
    url = `mongodb://${host}:${port}/${database}`;
  }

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

/** Resolved once per process; same object on subsequent calls. */
export function getDatabaseConfig(): DatabaseConfig {
  if (!cachedDatabaseConfig) {
    cachedDatabaseConfig = buildDatabaseConfig();
  }
  return cachedDatabaseConfig;
}

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;

export function getMongoClient(): MongoClient {
  if (!mongoClient) {
    const config = getDatabaseConfig();
    mongoClient = new MongoClient(config.url);
  }
  return mongoClient;
}

export function getMongoDb(): Db {
  if (!mongoDb) {
    const config = getDatabaseConfig();
    const client = getMongoClient();
    mongoDb = client.db(config.database ?? "wisestackai");
  }
  return mongoDb;
}

export function getBetterAuthDatabaseAdapter() {
  const db = getMongoDb();
  return mongodbAdapter(db, { usePlural: true });
}
