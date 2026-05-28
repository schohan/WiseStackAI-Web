import type { IncomingMessage, ServerResponse } from "node:http";
import { ContractValidationError } from "@contracts";
import { checkBearer } from "./auth";
import type { MockConfig } from "./config";
import type { JobRegistry } from "./job-registry";
import type { Logger } from "./logger";
import { getScenario, listScenarios, realClock } from "./scenarios";
import { parseEvalSubmitPayload } from "./submit-payload";

interface Context {
  config: MockConfig;
  registry: JobRegistry;
  logger: Logger;
}

export function buildContext(config: MockConfig, registry: JobRegistry, logger: Logger): Context {
  return { config, registry, logger };
}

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

export async function dispatch(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: Context,
): Promise<void> {
  const url = new URL(req.url ?? "/", `http://localhost`);
  const path = url.pathname;
  const method = req.method ?? "GET";

  ctx.logger.debug({ method, path }, "request");

  if (method === "GET" && path === "/healthz") {
    return send(res, 200, { status: "ok", scenarios: listScenarios().length });
  }

  const evalRunMatch = method === "POST" && path === "/evals/run";
  const evalStatusMatch = path.match(/^\/evals\/([^/]+)\/status$/);
  const evalResultsMatch = path.match(/^\/evals\/([^/]+)\/results$/);
  const evalCancelMatch = path.match(/^\/evals\/([^/]+)\/cancel$/);

  const needsAuth =
    evalRunMatch ||
    (evalStatusMatch && method === "GET") ||
    (evalResultsMatch && method === "GET") ||
    (evalCancelMatch && method === "POST");

  if (needsAuth && !requireAuth(req, res, ctx)) return;

  if (evalRunMatch) {
    return await handleEvalRun(req, res, ctx);
  }

  if (method === "GET" && evalStatusMatch) {
    return handleEvalStatus(res, ctx, decodeURIComponent(evalStatusMatch[1]));
  }

  if (method === "GET" && evalResultsMatch) {
    return handleEvalResults(res, ctx, decodeURIComponent(evalResultsMatch[1]));
  }

  if (method === "POST" && evalCancelMatch) {
    return await handleEvalCancel(res, ctx, decodeURIComponent(evalCancelMatch[1]));
  }

  send(res, 404, { error: "not_found", path });
}

async function handleEvalRun(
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

  let payload;
  try {
    payload = parseEvalSubmitPayload(body);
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
    (payload.eval_config?.metadata as Record<string, unknown> | undefined)?.[
      "mock_scenario"
    ]?.toString() ?? ctx.config.defaultScenario;
  const scenario = getScenario(scenarioName);
  if (!scenario) {
    return send(res, 400, { error: "unknown_scenario", scenario: scenarioName });
  }

  const existing = ctx.registry.get(payload.run_id);
  if (existing && existing.status !== "completed" && existing.status !== "failed" && existing.status !== "cancelled") {
    return send(res, 409, { error: "job_already_active", job_id: payload.run_id });
  }

  const entry = ctx.registry.register({
    runId: payload.run_id,
    status: "queued",
    startedAt: Date.now(),
    scenarioName,
  });

  send(res, 202, { job_id: payload.run_id, status: "queued", scenario: scenarioName });

  const child = ctx.logger.child({ runId: payload.run_id, scenario: scenarioName });
  child.info("scenario starting");
  void scenario({
    payload,
    registry: ctx.registry,
    abortSignal: entry.abort.signal,
    clock: realClock,
    logger: child,
  }).catch((err) => {
    child.error({ err: (err as Error).message }, "scenario failed");
  });
}

function handleEvalStatus(res: ServerResponse, ctx: Context, jobId: string): void {
  const entry = ctx.registry.get(jobId);
  if (!entry) {
    return send(res, 404, { job_id: jobId, error: "not_found" });
  }
  send(res, 200, {
    job_id: jobId,
    status: entry.status,
    progress: entry.progress,
    message: entry.message,
    started_at: new Date(entry.startedAt).toISOString(),
    completed_at: entry.completedAt ? new Date(entry.completedAt).toISOString() : undefined,
    error_message: entry.errorMessage,
  });
}

function handleEvalResults(res: ServerResponse, ctx: Context, jobId: string): void {
  const entry = ctx.registry.get(jobId);
  if (!entry) {
    return send(res, 404, { job_id: jobId, error: "not_found" });
  }
  if (entry.status !== "completed") {
    return send(res, 409, {
      job_id: jobId,
      status: entry.status,
      error: "results_not_ready",
    });
  }
  if (!entry.results) {
    return send(res, 500, { job_id: jobId, error: "results_missing" });
  }
  send(res, 200, {
    job_id: jobId,
    status: "completed",
    summary: entry.results.summary,
    results: entry.results.results,
  });
}

async function handleEvalCancel(
  res: ServerResponse,
  ctx: Context,
  jobId: string,
): Promise<void> {
  const entry = ctx.registry.get(jobId);
  if (!entry) {
    return send(res, 404, { job_id: jobId, error: "not_found" });
  }
  const cancelled = ctx.registry.cancel(jobId);
  send(res, 200, { job_id: jobId, cancelled });
}
