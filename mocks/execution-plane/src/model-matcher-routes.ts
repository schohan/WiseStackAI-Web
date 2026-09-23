import type { IncomingMessage, ServerResponse } from "node:http";
import { ContractValidationError } from "@contracts";
import { isOpenRouterTrialsEnabled, type MockConfig } from "./config";
import type { Logger } from "./logger";
import type { TrialJobRegistry } from "./trial-job-registry";
import { createOpenRouterChatFn, runLiveTrial } from "./trial-live-runner";
import { runMockTrial } from "./trial-runner";
import { parseTrialSubmitPayload } from "./trial-submit-payload";

interface TrialContext {
  config: MockConfig;
  trialRegistry: TrialJobRegistry;
  logger: Logger;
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

export async function dispatchTrials(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: TrialContext,
  path: string,
  method: string,
): Promise<boolean> {
  const runMatch = method === "POST" && path === "/trials/run";
  const statusMatch = path.match(/^\/trials\/([^/]+)\/status$/);
  const resultsMatch = path.match(/^\/trials\/([^/]+)\/results$/);
  const cancelMatch = path.match(/^\/trials\/([^/]+)\/cancel$/);

  if (!runMatch && !statusMatch && !resultsMatch && !cancelMatch) {
    return false;
  }

  if (runMatch) {
    return await handleTrialRun(req, res, ctx);
  }
  if (method === "GET" && statusMatch) {
    return handleTrialStatus(res, ctx, decodeURIComponent(statusMatch[1]));
  }
  if (method === "GET" && resultsMatch) {
    return handleTrialResults(res, ctx, decodeURIComponent(resultsMatch[1]));
  }
  if (method === "POST" && cancelMatch) {
    return handleTrialCancel(res, ctx, decodeURIComponent(cancelMatch[1]));
  }
  return false;
}

async function handleTrialRun(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: TrialContext,
): Promise<true> {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    send(res, 400, { error: "invalid_json" });
    return true;
  }

  let payload;
  try {
    payload = parseTrialSubmitPayload(body);
  } catch (err) {
    if (err instanceof ContractValidationError) {
      send(res, 422, {
        error: "schema_violation",
        contract: err.contract,
        issues: err.issues,
      });
      return true;
    }
    throw err;
  }

  const existing = ctx.trialRegistry.get(payload.job_id);
  if (
    existing &&
    existing.status !== "completed" &&
    existing.status !== "failed" &&
    existing.status !== "cancelled"
  ) {
    send(res, 409, { error: "job_already_active", job_id: payload.job_id });
    return true;
  }

  const explicitScenario =
    typeof payload.metadata?.mock_scenario === "string"
      ? payload.metadata.mock_scenario
      : undefined;
  const useLive = !explicitScenario && isOpenRouterTrialsEnabled(ctx.config);
  const scenarioName = explicitScenario ?? (useLive ? "openrouter" : ctx.config.defaultScenario);

  const entry = ctx.trialRegistry.register({
    jobId: payload.job_id,
    status: "queued",
    startedAt: Date.now(),
    request: payload,
    scenarioName,
  });

  send(res, 202, { job_id: payload.job_id, status: "queued", scenario: scenarioName });

  const child = ctx.logger.child({ jobId: payload.job_id });
  if (useLive) {
    child.info({ scenario: scenarioName }, "live trial starting");
    void runLiveTrial({
      payload,
      registry: ctx.trialRegistry,
      abortSignal: entry.abort.signal,
      logger: child,
      chat: createOpenRouterChatFn(ctx.config),
    }).catch((err) => {
      child.error({ err: (err as Error).message }, "live trial runner failed");
    });
  } else {
    child.info({ scenario: scenarioName }, "mock trial starting");
    void runMockTrial({
      payload,
      registry: ctx.trialRegistry,
      abortSignal: entry.abort.signal,
      logger: child,
      scenarioName,
    }).catch((err) => {
      child.error({ err: (err as Error).message }, "mock trial runner failed");
    });
  }

  return true;
}

function handleTrialStatus(
  res: ServerResponse,
  ctx: TrialContext,
  jobId: string,
): true {
  const entry = ctx.trialRegistry.get(jobId);
  if (!entry) {
    send(res, 404, { job_id: jobId, error: "not_found" });
    return true;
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
  return true;
}

function handleTrialResults(
  res: ServerResponse,
  ctx: TrialContext,
  jobId: string,
): true {
  const entry = ctx.trialRegistry.get(jobId);
  if (!entry) {
    send(res, 404, { job_id: jobId, error: "not_found" });
    return true;
  }
  if (entry.status !== "completed") {
    send(res, 409, {
      job_id: jobId,
      status: entry.status,
      error: "results_not_ready",
    });
    return true;
  }
  send(res, 200, {
    job_id: jobId,
    status: "completed",
    outputs: entry.outputs ?? [],
    ...(entry.errorMessage ? { error_message: entry.errorMessage } : {}),
  });
  return true;
}

function handleTrialCancel(
  res: ServerResponse,
  ctx: TrialContext,
  jobId: string,
): true {
  const entry = ctx.trialRegistry.get(jobId);
  if (!entry) {
    send(res, 404, { job_id: jobId, error: "not_found" });
    return true;
  }
  const cancelled = ctx.trialRegistry.cancel(jobId);
  if (cancelled) {
    ctx.trialRegistry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
  }
  send(res, 200, { job_id: jobId, cancelled });
  return true;
}
