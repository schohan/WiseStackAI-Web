/**
 * Test setup file for Vitest
 * This file runs before all tests
 */

import { beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { MongoClient, Db } from 'mongodb';

// Test database configuration
const TEST_DB_NAME = 'aistackpilot_test';
const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'mongodb://localhost:27017';

let testClient: MongoClient | null = null;
let testDb: Db | null = null;

/**
 * Get test database instance
 */
export async function getTestDatabase(): Promise<Db> {
  if (!testClient) {
    testClient = new MongoClient(TEST_DB_URL);
    await testClient.connect();
  }
  if (!testDb) {
    testDb = testClient.db(TEST_DB_NAME);
  }
  return testDb;
}

/**
 * Clean up test database
 */
export async function cleanupTestDatabase(): Promise<void> {
  if (testDb) {
    const collections = await testDb.listCollections().toArray();
    for (const collection of collections) {
      await testDb.collection(collection.name).deleteMany({});
    }
  }
}

/**
 * Close test database connection
 */
export async function closeTestDatabase(): Promise<void> {
  if (testClient) {
    await testClient.close();
    testClient = null;
    testDb = null;
  }
}

// Setup and teardown hooks
beforeAll(async () => {
  // Ensure test database is available
  await getTestDatabase();
});

afterEach(async () => {
  // Clean up after each test
  await cleanupTestDatabase();
});

afterAll(async () => {
  // Close database connection after all tests
  await closeTestDatabase();
});

