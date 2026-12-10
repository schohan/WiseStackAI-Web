import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient, type Db } from "mongodb";

/** apps/control-plane, where the control plane's env files live. */
const CONTROL_PLANE_DIR = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Same files as scripts/dev-test: apps/control-plane/.env.test when present, otherwise
 * apps/control-plane/.env.e2e.
 */
export function testConfigPath(): string {
  const root = CONTROL_PLANE_DIR;
  const preferred = resolve(root, ".env.test");
  if (existsSync(preferred)) return preferred;
  const fallback = resolve(root, ".env.e2e");
  if (existsSync(fallback)) return fallback;
  throw new Error("No .env.test or .env.e2e test config found");
}

export function readTestConfig(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(testConfigPath(), "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    out[trimmed.slice(0, index)] = trimmed.slice(index + 1);
  }
  return out;
}

function assertTestDatabaseName(name: string): void {
  if (name === "test" || name.endsWith("-test")) return;
  throw new Error(`Refusing to use database "${name}". Test config must point at a test database.`);
}

export async function connectTestConfigDatabase(): Promise<{
  db: Db;
  name: string;
  configPath: string;
  close: () => Promise<void>;
}> {
  const configPath = testConfigPath();
  const cfg = readTestConfig();
  const name = cfg.DATABASE_NAME || "wisestackai-test";
  assertTestDatabaseName(name);

  let url = cfg.DATABASE_URL;
  if (!url) {
    const host = cfg.DATABASE_HOST || "localhost";
    const port = cfg.DATABASE_PORT || "27017";
    const user = cfg.DATABASE_USER || "";
    const password = cfg.DATABASE_PASSWORD || "";
    url =
      user && password
        ? `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${name}`
        : `mongodb://${host}:${port}/${name}`;
    if (cfg.DATABASE_AUTH_SOURCE) {
      url += `?authSource=${encodeURIComponent(cfg.DATABASE_AUTH_SOURCE)}`;
    }
  }

  const client = new MongoClient(url);
  await client.connect();
  return {
    db: client.db(name),
    name,
    configPath,
    close: () => client.close(),
  };
}
