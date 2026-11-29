import type { IncomingMessage, ServerResponse } from "node:http";
import { ContractValidationError } from "@contracts";
import { checkBearer } from "./auth";
import type { MockConfig } from "./config";
import type { JobRegistry } from "./job-registry";
import type { Logger } from "./logger";
import { getScenario, listScenarios, realClock } from "./scenarios";
import { parseEvalSubmitPayload } from "./submit-payload";
import type { SynthesisJobRegistry } from "./synthesis-job-registry";
import { dispatchSynthesis } from "./synthesis-routes";
import { dispatchAdmin } from "./admin-routes";
import type { TrialJobRegistry } from "./quick-compare-job-registry";
import { dispatchQuickCompare } from "./quick-compare-routes";

interface Context {
  config: MockConfig;
  registry: JobRegistry;
  synthesisRegistry: SynthesisJobRegistry;
  trialRegistry: TrialJobRegistry;
  logger: Logger;
}

export function buildContext(
  config: MockConfig,
  registry: JobRegistry,
  synthesisRegistry: SynthesisJobRegistry,
  trialRegistry: TrialJobRegistry,
  logger: Logger,
): Context {
  return { config, registry, synthesisRegistry, trialRegistry, logger };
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

  if (method === "GET" && path === "/readyz") {
    return send(res, 200, { status: "ok" });
  }

  const evalRunMatch = method === "POST" && path === "/evals/run";
  const evalStatusMatch = path.match(/^\/evals\/([^/]+)\/status$/);
  const evalResultsMatch = path.match(/^\/evals\/([^/]+)\/results$/);
  const evalTraceMatch = path.match(/^\/evals\/([^/]+)\/trace$/);
  const evalCancelMatch = path.match(/^\/evals\/([^/]+)\/cancel$/);

  const synthesisRunMatch = method === "POST" && path === "/synthesis/run";
  const synthesisStatusMatch = path.match(/^\/synthesis\/([^/]+)\/status$/);
  const synthesisResultsMatch = path.match(/^\/synthesis\/([^/]+)\/results$/);
  const synthesisCancelMatch = path.match(/^\/synthesis\/([^/]+)\/cancel$/);

  const trialRunMatch =
    method === "POST" && (path === "/quick-compare/run" || path === "/trials/run");
  const trialStatusMatch =
    path.match(/^\/quick-compare\/([^/]+)\/status$/) ??
    path.match(/^\/trials\/([^/]+)\/status$/);
  const trialResultsMatch =
    path.match(/^\/quick-compare\/([^/]+)\/results$/) ??
    path.match(/^\/trials\/([^/]+)\/results$/);
  const trialCancelMatch =
    path.match(/^\/quick-compare\/([^/]+)\/cancel$/) ??
    path.match(/^\/trials\/([^/]+)\/cancel$/);

  const adminMatch = path.startsWith("/admin/");

  const needsAuth =
    adminMatch ||
    evalRunMatch ||
    synthesisRunMatch ||
    trialRunMatch ||
    (evalStatusMatch && method === "GET") ||
    (evalResultsMatch && method === "GET") ||
    (evalTraceMatch && method === "GET") ||
    (evalCancelMatch && method === "POST") ||
    (synthesisStatusMatch && method === "GET") ||
    (synthesisResultsMatch && method === "GET") ||
    (synthesisCancelMatch && method === "POST") ||
    (trialStatusMatch && method === "GET") ||
    (trialResultsMatch && method === "GET") ||
    (trialCancelMatch && method === "POST");

  if (needsAuth && !requireAuth(req, res, ctx)) return;

  if (adminMatch) {
    const handled = dispatchAdmin(
      res,
      path,
      method,
      ctx.registry,
      ctx.synthesisRegistry,
      ctx.trialRegistry,
    );
    if (handled) return;
  }

  if (synthesisRunMatch || synthesisStatusMatch || synthesisResultsMatch || synthesisCancelMatch) {
    const handled = await dispatchSynthesis(req, res, ctx, path, method);
    if (handled) return;
  }

  if (trialRunMatch || trialStatusMatch || trialResultsMatch || trialCancelMatch) {
    const handled = await dispatchQuickCompare(req, res, ctx, path, method);
    if (handled) return;
  }

  if (evalRunMatch) {
    return await handleEvalRun(req, res, ctx);
  }

  if (method === "GET" && evalStatusMatch) {
    return handleEvalStatus(res, ctx, decodeURIComponent(evalStatusMatch[1]));
  }

  if (method === "GET" && evalResultsMatch) {
    return handleEvalResults(res, ctx, decodeURIComponent(evalResultsMatch[1]));
  }

  if (method === "GET" && evalTraceMatch) {
    return handleEvalTrace(res, ctx, decodeURIComponent(evalTraceMatch[1]));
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
    payload,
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

function handleEvalTrace(res: ServerResponse, ctx: Context, jobId: string): void {
  const entry = ctx.registry.get(jobId);
  if (!entry) {
    return send(res, 404, { job_id: jobId, error: "not_found" });
  }
  send(res, 200, { job_id: jobId, events: [] });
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
