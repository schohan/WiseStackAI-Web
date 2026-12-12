/**
 * Process entry point for the container image (`node apps/control-plane/dist/runtime/main.mjs`).
 *
 *   (no command)   the long-running process ROLE picks:
 *                    web     the Astro server (pages and API) on $PORT
 *                    worker  the background job worker
 *                    all     both in one process (local development, single-box setups)
 *   migrate        check the database target, apply migrations and seeds, exit
 *   maintenance    one maintenance pass under a database lease, exit
 *   reset-password set the superadmin's password to SUPERADMIN_PASSWORD (from bootstrap.env), exit
 *   check-env      check the settings for ROLE (or `check-env migrate|maintenance`), exit
 *
 * Every command checks its settings first and exits 1 with the missing names.
 * Built to dist/runtime/main.mjs by `pnpm build`. In development, run the worker with
 * `pnpm dev:worker` next to `pnpm dev`.
 */
import "../lib/load-env";
import { existsSync } from "node:fs";
import type { Server } from "node:http";
import { hostname } from "node:os";
import { fileURLToPath } from "node:url";
import { jobWorker, processRole } from "../lib/config";
import { ensureMongoConnected, getMongoDb } from "../lib/db-config";
import { createJobHandlers } from "../lib/modules/job-queue/job-handlers";
import { JobQueueRepository } from "../lib/modules/job-queue/job-queue.repository";
import { JobWorker } from "../lib/modules/job-queue/job-worker";
import { resetSuperadminPassword } from "../lib/db/reset-superadmin-password.core";
import { runMaintenance } from "../lib/modules/maintenance/maintenance";
import { logger } from "../lib/shared/logger";
import { checkEnv, formatEnvCheck, type RuntimeCommand } from "./env-check";
import { migrate } from "./migrate";

/** Long enough to outlive a few missed renewals, short enough to recover a dead worker fast. */
const LEASE_MS = 60_000;
const POLL_MS = 2_000;
const CANCEL_CHECK_MS = 2_000;
/**
 * How long web requests and running jobs get to finish after SIGTERM. Under Cloud Run's 10 s
 * stop grace period; Fargate (30 s) and Docker Compose (stop_grace_period) allow longer.
 */
const DRAIN_MS = 8_000;

const COMMANDS = new Set(["migrate", "maintenance", "reset-password", "check-env"]);
const CHECK_TARGETS = new Set<RuntimeCommand>(["web", "worker", "all", "migrate", "maintenance"]);

async function startWeb(): Promise<Server> {
  const entry = fileURLToPath(new URL("../server/entry.mjs", import.meta.url));
  if (!existsSync(entry)) {
    throw new Error(`Astro server build not found at ${entry}. Run \`pnpm build\` first.`);
  }
  // Start the server here rather than on import, to keep its handle for shutdown.
  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  const { startServer } = (await import(/* @vite-ignore */ entry)) as {
    startServer: () => { server: { server: Server } };
  };
  return startServer().server.server;
}

/** Stops taking connections and waits up to `ms` for in-flight requests. Open event streams are cut. */
function drainWeb(server: Server, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
    server.closeIdleConnections();
  });
}

async function startWorker(): Promise<JobWorker> {
  await ensureMongoConnected();
  const db = getMongoDb();
  const worker = new JobWorker(
    new JobQueueRepository(db),
    createJobHandlers(db),
    {
      concurrency: jobWorker.concurrency,
      leaseMs: LEASE_MS,
      pollMs: POLL_MS,
      cancelCheckMs: CANCEL_CHECK_MS,
      drainMs: DRAIN_MS,
    },
    logger.child({ component: "job-worker" }),
  );
  worker.start();
  return worker;
}

/** Exits 1, naming the problems, when the settings for `command` are incomplete. */
function requireSettings(command: RuntimeCommand): void {
  const result = checkEnv(process.env, command);
  if (result.missing.length || result.problems.length) {
    // console.error writes synchronously; pino may not flush before exit.
    console.error(formatEnvCheck(command, result));
    process.exit(1);
  }
}

async function runLongLived(): Promise<void> {
  const role = processRole.role;
  requireSettings(role);
  logger.info({ role }, "process starting");
  const web = role === "web" || role === "all" ? await startWeb() : null;
  const worker = role === "worker" || role === "all" ? await startWorker() : null;

  let stopping = false;
  const shutdown = async (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal, role }, "process stopping");
    await Promise.all([web ? drainWeb(web, DRAIN_MS) : null, worker?.stop()]);
    process.exit(0);
  };
  process.on("SIGTERM", (signal) => void shutdown(signal));
  process.on("SIGINT", (signal) => void shutdown(signal));
}

async function resetPassword(): Promise<void> {
  requireSettings("maintenance");
  const email = process.env.SUPERADMIN_EMAIL;
  const password = process.env.SUPERADMIN_PASSWORD;
  if (!email || !password) {
    console.error("reset-password needs SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD (bootstrap.env).");
    process.exit(1);
  }
  await ensureMongoConnected();
  await resetSuperadminPassword(getMongoDb(), email, password);
  console.log(`[reset-password] password changed for ${email}`);
}

async function runMaintenanceOnce(): Promise<void> {
  requireSettings("maintenance");
  await ensureMongoConnected();
  const result = await runMaintenance(getMongoDb(), `${hostname()}:${process.pid}`);
  if (result.ran) logger.info({ results: result.results }, "maintenance done");
  else logger.info({ heldBy: result.heldBy }, "maintenance skipped: another run holds the lease");
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (command === undefined) return runLongLived();
  if (!COMMANDS.has(command)) {
    console.error(`Unknown command "${command}". Use migrate, maintenance, reset-password or check-env, or none to start ROLE.`);
    process.exit(2);
  }

  if (command === "check-env") {
    const target = (process.argv[3] ?? processRole.role) as RuntimeCommand;
    if (!CHECK_TARGETS.has(target)) {
      console.error(`check-env takes web, worker, all, migrate or maintenance (got "${target}").`);
      process.exit(2);
    }
    requireSettings(target);
    console.log(`Settings check for "${target}" passed.`);
  } else if (command === "migrate") {
    requireSettings("migrate");
    await migrate();
  } else if (command === "reset-password") {
    await resetPassword();
  } else {
    await runMaintenanceOnce();
  }
  // The Mongo driver keeps the event loop alive; one-off commands end here.
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("[runtime] failed:", error);
  process.exit(1);
});
