/**
 * Process entry point for the container image. ROLE picks what runs:
 *   web     the Astro server (pages and API)
 *   worker  the background job worker
 *   all     both in one process (local development, single-box setups)
 *
 * Built to dist/runtime/main.mjs by `pnpm build`. In development, run the worker with
 * `pnpm dev:worker` next to `pnpm dev`.
 */
import "../lib/load-env";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { jobWorker, processRole } from "../lib/config";
import { ensureMongoConnected, getMongoDb } from "../lib/db-config";
import { createJobHandlers } from "../lib/modules/job-queue/job-handlers";
import { JobQueueRepository } from "../lib/modules/job-queue/job-queue.repository";
import { JobWorker } from "../lib/modules/job-queue/job-worker";
import { logger } from "../lib/shared/logger";

/** Long enough to outlive a few missed renewals, short enough to recover a dead worker fast. */
const LEASE_MS = 60_000;
const POLL_MS = 2_000;
const CANCEL_CHECK_MS = 2_000;
/** Under Cloud Run's 10 s stop grace period; Fargate and Docker allow longer. */
const DRAIN_MS = 8_000;

async function startWeb(): Promise<void> {
  const entry = fileURLToPath(new URL("../server/entry.mjs", import.meta.url));
  if (!existsSync(entry)) {
    throw new Error(`Astro server build not found at ${entry}. Run \`pnpm build\` first.`);
  }
  // The standalone Node adapter starts listening on HOST:PORT when imported.
  await import(/* @vite-ignore */ entry);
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

async function main(): Promise<void> {
  const role = processRole.role;
  logger.info({ role }, "process starting");
  if (role === "web" || role === "all") await startWeb();
  const worker = role === "worker" || role === "all" ? await startWorker() : null;

  let stopping = false;
  const shutdown = async (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal, role }, "process stopping");
    await worker?.stop();
    process.exit(0);
  };
  process.on("SIGTERM", (signal) => void shutdown(signal));
  process.on("SIGINT", (signal) => void shutdown(signal));
}

main().catch((error: unknown) => {
  // console.error writes synchronously; pino may not flush before exit.
  console.error("[runtime] process failed to start:", error);
  process.exit(1);
});
