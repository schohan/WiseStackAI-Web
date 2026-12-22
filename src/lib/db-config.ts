import { MongoClient, type Db } from "mongodb";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { databaseEnv } from "./config";
import { watchDatabase } from "./shared/dependency-log";
import { logger } from "./shared/logger";
import { isTestEnv } from "./shared/node-env";

interface DatabaseConfig {
  provider: "mongodb";
  url: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
}

const MONGO_RETRY_INTERVAL_MS = 60_000;
const MONGO_MAX_RETRY_ATTEMPTS = 60;
const MONGO_SERVER_SELECTION_TIMEOUT_MS = 10_000;
/** How long a page or API call waits for a database that isn't answering, e.g. while it elects a primary. */
const REQUEST_WAIT_MS = 3_000;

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

  logger.info({ database }, "using database");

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

function isAutoConnectDisabled(): boolean {
  return (
    process.env.VITEST === "true" ||
    isTestEnv(process.env.NODE_ENV) ||
    process.env.SKIP_MONGO_AUTO_CONNECT === "true"
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let mongoConnected = false;
let mongoGivenUp = false;
let mongoAttemptCount = 0;
let mongoConnectLoopPromise: Promise<void> | null = null;
let mongoConnectInFlight = false;
let mongoGiveUpError: Error | null = null;
let lastMongoError: Error | null = null;
/** Whether each client's servers can take writes now. Absent until the client has looked. */
const clientCanWrite = new WeakMap<MongoClient, boolean>();

/** Thrown for a standalone mongod: a settings problem, so it is not retried. */
export class StandaloneMongoError extends Error {
  constructor() {
    super(
      "MongoDB is a standalone server, but WiseStackAI needs a replica set (one node is enough) for " +
        "transactions. Start mongod with a replica set name and run rs.initiate() once: " +
        "docs/runbooks/00-new-database.md.",
    );
    this.name = "StandaloneMongoError";
  }
}

/**
 * Throws StandaloneMongoError unless a `hello` reply comes from a replica set member or a mongos
 * router, the only servers that run transactions. Atlas is always one of them.
 */
export function requireReplicaSet(hello: { setName?: unknown; msg?: unknown }): void {
  if (typeof hello.setName === "string" || hello.msg === "isdbgrid") return;
  throw new StandaloneMongoError();
}

type ConnectionWaiter = {
  resolve: () => void;
  reject: (error: Error) => void;
};

const mongoConnectionWaiters: ConnectionWaiter[] = [];

function notifyMongoConnected(): void {
  mongoConnected = true;
  mongoGivenUp = false;
  mongoGiveUpError = null;
  lastMongoError = null;
  for (const waiter of mongoConnectionWaiters.splice(0)) {
    waiter.resolve();
  }
}

function giveUp(error: Error): void {
  mongoGivenUp = true;
  mongoGiveUpError = error;
  notifyMongoGivenUp(error);
}

/** Why connecting stopped: the setup problem, or the retries running out. */
function givenUpError(): Error {
  return mongoGiveUpError ?? new Error(`MongoDB unavailable after ${MONGO_MAX_RETRY_ATTEMPTS} connection attempts`);
}

function notifyMongoGivenUp(error: Error): void {
  for (const waiter of mongoConnectionWaiters.splice(0)) {
    waiter.reject(error);
  }
}

async function resetDerivedMongoState(): Promise<void> {
  try {
    const { resetAuthInstance } = await import("./auth");
    resetAuthInstance();
  } catch {
    // Auth module may not be loaded yet.
  }
}

async function closeMongoClient(): Promise<void> {
  if (mongoClient) {
    try {
      await mongoClient.close();
    } catch {
      // Ignore close errors while resetting a broken client.
    }
  }

  mongoClient = null;
  mongoDb = null;
  mongoConnected = false;
  await resetDerivedMongoState();
}

const WRITABLE_SERVER_TYPES = new Set(["RSPrimary", "Mongos", "LoadBalancer", "Standalone"]);

/** The driver checks its servers in the background; keep what it finds, so requests needn't time out to know. */
function watchAvailability(client: MongoClient): void {
  client.on("topologyDescriptionChanged", ({ newDescription }) => {
    const servers = [...newDescription.servers.values()];
    const canWrite = servers.some((server) => WRITABLE_SERVER_TYPES.has(server.type));
    const lost = client === mongoClient && clientCanWrite.get(client) === true && !canWrite;
    clientCanWrite.set(client, canWrite);
    // A client still connecting isn't `mongoClient` yet, but its error is already worth showing.
    if (mongoClient && client !== mongoClient) return;
    lastMongoError = canWrite ? null : (servers.find((server) => server.error)?.error ?? lastMongoError);
    if (lost) logger.warn({ err: lastMongoError }, "[mongodb] Connection lost");
  });
}

function createMongoClient(url: string): MongoClient {
  const client = new MongoClient(url, {
    serverSelectionTimeoutMS: MONGO_SERVER_SELECTION_TIMEOUT_MS,
    monitorCommands: true,
  });
  watchDatabase(client);
  watchAvailability(client);
  return client;
}

async function attemptMongoConnect(): Promise<boolean> {
  if (mongoConnectInFlight) {
    return mongoConnected;
  }

  mongoConnectInFlight = true;
  try {
    await closeMongoClient();

    const config = getDatabaseConfig();
    const client = createMongoClient(config.url);
    await client.connect();

    const db = client.db(config.database ?? "wisestackai");
    requireReplicaSet(await db.command({ hello: 1 }));

    mongoClient = client;
    mongoDb = db;
    mongoAttemptCount = 0;
    notifyMongoConnected();

    logger.info("[mongodb] Connected successfully");
    return true;
  } catch (error) {
    if (error instanceof StandaloneMongoError) {
      // Retrying can't fix the server's setup: stop here and say how to fix it.
      logger.error(`[mongodb] ${error.message}`);
      lastMongoError = error;
      await closeMongoClient();
      giveUp(error);
      return false;
    }
    lastMongoError = error instanceof Error ? error : new Error(String(error));
    logger.warn(`[mongodb] Connection attempt failed: ${lastMongoError.message}`);
    await closeMongoClient();
    return false;
  } finally {
    mongoConnectInFlight = false;
  }
}

async function runMongoConnectLoop(): Promise<void> {
  while (!mongoConnected && !mongoGivenUp) {
    const connected = await attemptMongoConnect();
    if (connected) {
      return;
    }

    // Counted here only: attempts made for a request must not use up the retries.
    mongoAttemptCount += 1;
    if (mongoAttemptCount >= MONGO_MAX_RETRY_ATTEMPTS) {
      const error = new Error(
        `MongoDB unavailable after ${MONGO_MAX_RETRY_ATTEMPTS} connection attempts`,
      );
      logger.error(`[mongodb] ${error.message}`);
      giveUp(error);
      return;
    }

    logger.info(
      `[mongodb] Retrying in ${MONGO_RETRY_INTERVAL_MS / 1000}s (attempt ${mongoAttemptCount}/${MONGO_MAX_RETRY_ATTEMPTS})`,
    );
    await sleep(MONGO_RETRY_INTERVAL_MS);
  }
}

/** Starts background MongoDB connection retries for the web app process. */
export function startMongoConnection(): void {
  if (isAutoConnectDisabled() || mongoConnected || mongoGivenUp || mongoConnectLoopPromise) {
    return;
  }

  mongoConnectLoopPromise = runMongoConnectLoop().finally(() => {
    mongoConnectLoopPromise = null;
  });
}

/** Waits until MongoDB is connected or all retry attempts are exhausted. */
export async function ensureMongoConnected(): Promise<void> {
  if (isAutoConnectDisabled()) {
    return;
  }

  if (mongoConnected) {
    return;
  }

  if (mongoGivenUp) {
    throw givenUpError();
  }

  if (!mongoConnectInFlight) {
    const connected = await attemptMongoConnect();
    if (connected) {
      return;
    }
    if (mongoGivenUp) {
      throw givenUpError();
    }
  }

  startMongoConnection();

  if (mongoConnected) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    if (mongoConnected) {
      resolve();
      return;
    }

    if (mongoGivenUp) {
      reject(
        givenUpError(),
      );
      return;
    }

    mongoConnectionWaiters.push({ resolve, reject });
  });
}

function canWriteNow(): boolean {
  return mongoClient !== null && clientCanWrite.get(mongoClient) === true;
}

/**
 * Whether a request can use the database, answered within `waitMs`. Unlike ensureMongoConnected,
 * which a worker can wait on for an hour, and unlike a query, which takes 10 seconds to give up.
 */
export async function isDatabaseReachable(waitMs = REQUEST_WAIT_MS): Promise<boolean> {
  if (isAutoConnectDisabled() || canWriteNow()) return true;
  if (mongoGiveUpError instanceof StandaloneMongoError) return false;

  // Try now rather than at the next retry, up to a minute away, so the app is back as soon as the database is.
  if (!mongoConnected) void attemptMongoConnect();
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await sleep(50);
    if (canWriteNow()) return true;
    if (!mongoConnected && !mongoConnectInFlight) return false;
  }
  return false;
}

/** Why the database can't be used, or null when it can or nothing has tried it yet. */
export function getDatabaseProblem(): { database: string; error: Error | null } | null {
  const down = mongoClient ? clientCanWrite.get(mongoClient) === false : lastMongoError !== null;
  return down ? { database: getDatabaseConfig().database ?? "", error: lastMongoError } : null;
}

/** Returns true when a broken Mongo client should be recreated and retried. */
export function handleMongoConnectionError(error: unknown): boolean {
  if (isAutoConnectDisabled()) {
    return false;
  }

  const message = error instanceof Error ? error.message : String(error);
  const isRecoverable =
    message.includes("Topology is closed") ||
    message.includes("MongoTopologyClosedError") ||
    message.includes("ECONNREFUSED") ||
    message.includes("MongoNetworkError");

  if (!isRecoverable) {
    return false;
  }

  mongoGivenUp = false;
  mongoGiveUpError = null;
  mongoAttemptCount = 0;
  void closeMongoClient().then(() => {
    startMongoConnection();
  });

  return true;
}

export function getMongoClient(): MongoClient {
  if (!mongoClient) {
    const config = getDatabaseConfig();
    mongoClient = createMongoClient(config.url);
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
