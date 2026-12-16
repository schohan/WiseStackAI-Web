import { randomUUID } from "node:crypto";
import { MongoClient, type Db } from "mongodb";
import { inject } from "vitest";

/**
 * The run's in-memory one-node replica set (started once in src/test/global-mongo.ts), the only kind
 * of MongoDB the app runs on, so transactions work as on Atlas. Every file shares it: use a database
 * name of your own (testDbName()), never a fixed one.
 */
export interface TestMongo {
  getUri(): string;
  /** No-op: the run's set is stopped once, after every file. Kept so tests read like any server's. */
  stop(): Promise<void>;
}

export async function startTestMongo(): Promise<TestMongo> {
  const uri = inject("mongoUri");
  return { getUri: () => uri, stop: async () => {} };
}

/** A database name no other test file uses. */
export function testDbName(label = "test"): string {
  return `${label}_${randomUUID().slice(0, 8)}`;
}

let client: MongoClient | null = null;
let db: Db | null = null;

export async function setupTestDb(): Promise<Db> {
  client = new MongoClient(inject("mongoUri"));
  await client.connect();
  db = client.db(testDbName());
  return db;
}

export async function teardownTestDb(): Promise<void> {
  if (db) await db.dropDatabase().catch(() => {});
  if (client) {
    await client.close();
    client = null;
  }
  db = null;
}

export async function clearTestDb(): Promise<void> {
  if (!db) return;
  const collections = await db.listCollections().toArray();
  for (const col of collections) {
    await db.collection(col.name).deleteMany({});
  }
}

export function getTestDb(): Db {
  if (!db) throw new Error("Test database not initialized. Call setupTestDb() first.");
  return db;
}
