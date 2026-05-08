import type { IncomingMessage, ServerResponse } from "node:http";
import {
  ContractValidationError,
  parseEvalRunRequest,
  type EvalRunRequest,
  type ExecutionStatusUpdate,
} from "@contracts";
import { checkBearer } from "./auth";
import { CallbackClient } from "./callback-client";
import type { MockConfig } from "./config";
import type { JobRegistry } from "./job-registry";
import type { Logger } from "./logger";
import { getScenario, realClock } from "./scenarios";

interface Context {
  config: MockConfig;
  registry: JobRegistry;
  logger: Logger;
  callback: CallbackClient;
}

export function buildContext(config: MockConfig, registry: JobRegistry, logger: Logger): Context {
  return {
    config,
    registry,
    logger,
    callback: new CallbackClient(
      config.controlPlaneCallbackUrl,
      config.internalServiceToken,
      logger,
    ),
  };
}

// ── Helpers ─────────────────────────────────────────────────────────────

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  return await new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8");
      if (raw.length === 0) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function requireAuth(req: IncomingMessage, res: ServerResponse, ctx: Context): boolean {
  const check = checkBearer(req, ctx.config.internalServiceToken);
  if (!check.ok) {
    send(res, 401, { error: "unauthorized", reason: check.reason });
    return false;
  }
  return true;
}

// ── Route table ─────────────────────────────────────────────────────────

export async function dispatch(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: Context,
): Promise<void> {
  const url = new URL(req.url ?? "/", `http://localhost`);
  const path = url.pathname;
  const method = req.method ?? "GET";

  ctx.logger.debug({ method, path }, "request");

  // Public health check (no auth).
  if (method === "GET" && path === "/healthz") {
    return send(res, 200, { status: "ok", scenarios: ctx.registry.size() });
  }

  // /internal/* requires bearer.
  if (path.startsWith("/internal/")) {
    if (!requireAuth(req, res, ctx)) return;
  }

  if (method === "POST" && path === "/internal/eval/run") {
    return await handleRun(req, res, ctx);
  }

  if (method === "POST" && path === "/internal/eval/cancel") {
    return await handleCancel(req, res, ctx);
  }

  const statusMatch = path.match(/^\/internal\/eval\/status\/([^/]+)$/);
  if (method === "GET" && statusMatch) {
    return handleStatus(res, ctx, decodeURIComponent(statusMatch[1]));
  }

  send(res, 404, { error: "not_found", path });
}

// ── Handlers ────────────────────────────────────────────────────────────

async function handleRun(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: Context,
): Promise<void> {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return send(res, 400, { error: "invalid_json" });
  }

  let request: EvalRunRequest;
  try {
    request = parseEvalRunRequest(body);
  } catch (err) {
    if (err instanceof ContractValidationError) {
      return send(res, 422, {
        error: "schema_violation",
        contract: err.contract,
        issues: err.issues,
      });
    }
    throw err;
  }

  const scenarioName =
    (request.eval_config?.metadata as Record<string, unknown> | undefined)?.[
      "mock_scenario"
    ]?.toString() ?? ctx.config.defaultScenario;
  const scenario = getScenario(scenarioName);
  if (!scenario) {
    return send(res, 400, {
      error: "unknown_scenario",
      scenario: scenarioName,
    });
  }

  const entry = ctx.registry.register({
    runId: request.run_id,
    status: "queued",
    startedAt: Date.now(),
    scenarioName,
  });

  // Respond 202 immediately; scenario runs detached.
  send(res, 202, { run_id: request.run_id, scenario: scenarioName });

  const child = ctx.logger.child({ runId: request.run_id, scenario: scenarioName });
  child.info("scenario starting");
  scenario({
    request,
    callback: ctx.callback,
    abortSignal: entry.abort.signal,
    clock: realClock,
    logger: child,
  })
    .then(() => {
      ctx.registry.setStatus(request.run_id, "completed");
      ctx.registry.remove(request.run_id);
    })
    .catch(async (err) => {
      child.error({ err: (err as Error).message }, "scenario failed");
      const failed: ExecutionStatusUpdate = {
        run_id: request.run_id,
        status: "failed",
        message: (err as Error).message,
        timestamp: new Date().toISOString(),
      };
      try {
        await ctx.callback.postStatus(request.run_id, failed);
      } finally {
        ctx.registry.setStatus(request.run_id, "failed");
        ctx.registry.remove(request.run_id);
      }
    });
}

async function handleCancel(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: Context,
): Promise<void> {
  let body: { run_id?: unknown };
  try {
    body = ((await readJson(req)) ?? {}) as { run_id?: unknown };
  } catch {
    return send(res, 400, { error: "invalid_json" });
  }
  const runId = typeof body.run_id === "string" ? body.run_id : undefined;
  if (!runId) {
    return send(res, 400, { error: "missing_run_id" });
  }
  const cancelled = ctx.registry.cancel(runId);
  send(res, 200, { run_id: runId, cancelled });
}

function handleStatus(res: ServerResponse, ctx: Context, runId: string): void {
  const entry = ctx.registry.get(runId);
  if (!entry) {
    return send(res, 404, { run_id: runId, error: "not_found" });
  }
  send(res, 200, {
    run_id: runId,
    status: entry.status,
    scenario: entry.scenarioName,
    startedAt: new Date(entry.startedAt).toISOString(),
  });
}
