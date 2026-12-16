import { MongoMemoryReplSet } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    /** URI of the run's one in-memory replica set; each test file uses a database of its own on it. */
    mongoUri: string;
  }
}

/**
 * Starts one in-memory one-node replica set for the whole run (vitest globalSetup). The app runs only
 * on replica sets, so tests do too; one set for every file avoids an election per file.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  project.provide("mongoUri", replSet.getUri());
  return async () => {
    await replSet.stop();
  };
}
