import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { startMockForTest } from "../src/test-harness";
import type { MockHandle } from "../src/server";

/**
 * End-to-end test: boot the mock + a stub Control Plane callback receiver,
 * POST a valid EvalRunRequest, assert the mock posts running → completed →
 * result back to us in order.
 */

interface CapturedCall {
  path: string;
  body: unknown;
  authHeader: string | undefined;
}

interface StubReceiver {
  url: string;
  calls: CapturedCall[];
  /** Resolves once `n` calls have been captured. */
  waitFor(n: number, timeoutMs?: number): Promise<CapturedCall[]>;
  stop(): Promise<void>;
}

async function startStubReceiver(): Promise<StubReceiver> {
  const calls: CapturedCall[] = [];
  let resolveNext: (() => void) | null = null;

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8");
      calls.push({
        path: req.url ?? "",
        body: raw.length ? JSON.parse(raw) : null,
        authHeader: typeof req.headers.authorization === "string" ? req.headers.authorization : undefined,
      });
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      res.end("{}");
      if (resolveNext) {
        const fn = resolveNext;
        resolveNext = null;
        fn();
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr !== null ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    waitFor: async (n, timeoutMs = 5000) => {
      const deadline = Date.now() + timeoutMs;
      while (calls.length < n) {
        if (Date.now() > deadline) {
          throw new Error(
            `timeout: expected ${n} callbacks but got ${calls.length}: ${JSON.stringify(calls.map((c) => c.path))}`,
          );
        }
        await new Promise<void>((r) => {
          resolveNext = r;
          setTimeout(r, 50);
        });
      }
      return calls;
    },
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe("mock execution plane — end-to-end", () => {
  let receiver: StubReceiver;
  let mock: MockHandle;

  beforeEach(async () => {
    receiver = await startStubReceiver();
    mock = await startMockForTest({
      controlPlaneCallbackUrl: receiver.url,
      internalServiceToken: "test-token",
    });
  });

  afterEach(async () => {
    await mock.stop();
    await receiver.stop();
  });

  it("returns 200 on /healthz without a bearer", async () => {
    const res = await fetch(`${mock.url}/healthz`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("rejects /internal/eval/run without a bearer", async () => {
    const res = await fetch(`${mock.url}/internal/eval/run`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(401);
  });

  it("rejects an invalid EvalRunRequest with 422", async () => {
    const res = await fetch(`${mock.url}/internal/eval/run`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-token",
      },
      body: JSON.stringify({ run_id: "x" }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("schema_violation");
  });

  it("accepts a valid run and posts running → completed → result", async () => {
    const runId = "run_test_001";
    const res = await fetch(`${mock.url}/internal/eval/run`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-token",
      },
      body: JSON.stringify({
        run_id: runId,
        dataset: { samples: [{ input: "hi", expected_output: "ok" }] },
        agent_config: {
          organization_id: "org",
          model_id: "m",
          provider_id: "p",
        },
      }),
    });
    expect(res.status).toBe(202);
    const accepted = (await res.json()) as { run_id: string };
    expect(accepted.run_id).toBe(runId);

    const calls = await receiver.waitFor(3);

    // running, completed (status), result
    expect(calls).toHaveLength(3);
    expect(calls[0].path).toBe(`/api/internal/evaluations/${runId}/status`);
    expect((calls[0].body as { status: string }).status).toBe("running");
    expect(calls[0].authHeader).toBe("Bearer test-token");

    expect(calls[1].path).toBe(`/api/internal/evaluations/${runId}/status`);
    expect((calls[1].body as { status: string }).status).toBe("completed");

    expect(calls[2].path).toBe(`/api/internal/evaluations/${runId}/result`);
    const result = calls[2].body as {
      run_id: string;
      status: string;
      metrics: Record<string, number>;
    };
    expect(result.run_id).toBe(runId);
    expect(result.status).toBe("completed");
    expect(result.metrics.tool_accuracy).toBeGreaterThan(0);
  });

  it("cancels an in-flight run and emits a cancelled status", async () => {
    const runId = "run_test_cancel";
    await fetch(`${mock.url}/internal/eval/run`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-token",
      },
      body: JSON.stringify({
        run_id: runId,
        dataset: {},
        agent_config: { organization_id: "o", model_id: "m", provider_id: "p" },
      }),
    });

    // Wait for at least the running callback
    await receiver.waitFor(1);

    // Cancel mid-flight
    const cancelRes = await fetch(`${mock.url}/internal/eval/cancel`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-token",
      },
      body: JSON.stringify({ run_id: runId }),
    });
    expect(cancelRes.status).toBe(200);
    const cancelBody = (await cancelRes.json()) as { cancelled: boolean };
    expect(cancelBody.cancelled).toBe(true);

    // Wait for the cancelled status callback
    const calls = await receiver.waitFor(2);
    const last = calls[calls.length - 1];
    expect(last.path).toBe(`/api/internal/evaluations/${runId}/status`);
    expect((last.body as { status: string }).status).toBe("cancelled");
  });
});
