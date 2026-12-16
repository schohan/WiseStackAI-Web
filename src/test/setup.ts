// Global test setup, run before each test file.
import { randomUUID } from "node:crypto";
import { inject } from "vitest";

// Code that reads the app's own database settings (getMongoDb(), getAuth(), seeds) must never reach
// a developer's real MongoDB: by default it gets a database of this file's own on the run's in-memory
// replica set (src/test/global-mongo.ts). DATABASE_URL wins over the DATABASE_* values in .env, and over
// one exported in the shell. A file that needs another target sets it with vi.stubEnv (in vi.hoisted
// when the code reads it at import).
const url = new URL(inject("mongoUri"));
url.pathname = `/app_${randomUUID().slice(0, 8)}`;
process.env.DATABASE_URL = url.toString();
