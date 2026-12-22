import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { ObjectId, type Db } from "mongodb";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { clearTestDb, setupTestDb, teardownTestDb } from "../test/helpers/mongodb";

/**
 * One request followed end to end: web queues a job, the worker runs it and calls a provider, and
 * `trace` puts the whole story back together from the shared log file.
 */
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wisestack-trace-"));
const env = { LOG_DIR: directory };
const REQUEST = "customer-request-1";
const ORG = "6b24116c9ecfedd083e096c1";

vi.mock("../lib/shared/logger", async (importOriginal) => {
  const original = await importOriginal<typeof import("../lib/shared/logger")>();
  const { readLogConfig } = await import("../lib/shared/log-config");
  const config = readLogConfig({ LOG_SINK: "file", LOG_DIR: directory, LOG_LEVEL: "info" });
  return { ...original, logger: original.createAppLogger(config) };
});

const { logger } = await import("../lib/shared/logger");
const { logRequest } = await import("../lib/shared/request-log");
const { watchOutgoingCalls } = await import("../lib/shared/dependency-log");
const { bindRequestIdentity, withRequestContext } = await import("../lib/request-context");
const { JobQueueRepository } = await import("../lib/modules/job-queue/job-queue.repository");
const { JobWorker } = await import("../lib/modules/job-queue/job-worker");
const { trace } = await import("./trace");

async function run(...args: string[]): Promise<{ code: number; text: string }> {
  const out: string[] = [];
  const code = await trace(args, env, (text) => out.push(text));
  return { code, text: out.join("\n") };
}

let db: Db;
let jobId: string;
const provider = http.createServer((_request, response) => response.writeHead(503).end("busy"));

beforeAll(async () => {
  db = await setupTestDb();
  await clearTestDb();
  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const providerUrl = `http://127.0.0.1:${(provider.address() as AddressInfo).port}/v1/chat?key=sk-live`;
  watchOutgoingCalls();
  const queue = new JobQueueRepository(db);

  await withRequestContext(async () => {
    const startedAt = performance.now();
    bindRequestIdentity({ userId: "user-1" });
    const job = await queue.enqueue({ type: "demo", payload: { organizationId: ORG }, maxAttempts: 1 });
    jobId = job._id.toHexString();
    await logRequest({ method: "POST", path: `/api/orgs/${ORG}/demo` }, new Response(null, { status: 202 }), startedAt);
  }, REQUEST, { orgId: ORG });
  await withRequestContext(
    () => logRequest({ method: "GET", path: "/api/other" }, Response.json({ code: "NOPE", error: "Not yours" }, { status: 403 }), performance.now()),
    "someone-else",
  );

  const worker = new JobWorker(
    queue,
    new Map([["demo", {
      run: async () => {
        await (await fetch(providerUrl)).text();
        logger.info("deep inside the job");
        throw new Error("provider said no");
      },
    }]]),
    { concurrency: 1, leaseMs: 5_000, pollMs: 20, cancelCheckMs: 1_000, drainMs: 1_000 },
    logger.child({ component: "job-worker" }),
  );
  worker.start();
  await vi.waitFor(async () => expect((await queue.get(new ObjectId(jobId)))?.status).toBe("failed"), { timeout: 5_000 });
  await worker.stop();
});

afterAll(async () => {
  provider.close();
  await teardownTestDb();
  fs.rmSync(directory, { recursive: true, force: true });
});

describe("trace", () => {
  it("follows a request from the API call through its job to the provider's answer", async () => {
    const { code, text } = await run(REQUEST);
    expect(code).toBe(0);
    const steps = [`POST`, "job queued", "job started", "outgoing call", "deep inside the job", "job failed", "provider said no"];
    const positions = steps.map((step) => text.indexOf(step));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions).not.toContain(-1);
    expect(text).toContain("user-1");
    expect(text).toContain(ORG);
    expect(text).toContain("status=503");
    expect(text).not.toContain("sk-live");
    expect(text).not.toContain("someone-else");
  });

  it("finds the same story from the job id", async () => {
    expect((await run(jobId)).text).toBe((await run(REQUEST)).text);
  });

  it("lists an organization's requests, and everything that went wrong", async () => {
    const org = await run(ORG);
    expect(org.text).toContain(REQUEST);
    expect(org.text).not.toContain("someone-else");
    const errors = await run("--errors", "--since", "1h");
    expect(errors.text).toContain("provider said no");
    expect(errors.text).toMatch(/someone-else.*403.*Not yours/);
  });

  it("writes each field once, so other tools can read the lines", async () => {
    const { text } = await run(REQUEST, "--json");
    for (const line of text.split("\n")) {
      const keys = [...line.matchAll(/[{,]"(requestId|jobId|orgId|userId|role)":/g)].map((match) => match[1]);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("says so when it is asked wrongly or finds nothing", async () => {
    expect((await run()).code).toBe(2);
    expect((await run("x", "--since", "soon")).code).toBe(2);
    expect((await run("no-such-id")).code).toBe(1);
    const out: string[] = [];
    expect(await trace(["x"], { LOG_DIR: path.join(directory, "none") }, (text) => out.push(text))).toBe(1);
    expect(out[0]).toContain("No log files");
  });
});
