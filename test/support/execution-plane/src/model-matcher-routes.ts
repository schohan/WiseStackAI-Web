import type { IncomingMessage, ServerResponse } from "node:http";
import { ContractValidationError } from "@contracts";
import { shouldRunLiveModelMatcher, type MockConfig } from "./config";
import type { Logger } from "./logger";
import type { TrialJobRegistry } from "./model-matcher-job-registry";
import { runLiveTrial } from "./model-matcher-live-runner";
import { createProviderChatFn } from "./provider-chat";
import { runMockTrial } from "./model-matcher-runner";
import { parseModelMatcherSubmitPayload } from "./model-matcher-submit-payload";

interface ModelMatcherContext {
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

function matchJobSubpath(
  path: string,
  suffix: "status" | "results" | "cancel",
): string | undefined {
  const canonical = path.match(new RegExp(`^\\/model-matcher\\/([^/]+)\\/${suffix}$`));
  if (canonical) return decodeURIComponent(canonical[1]);
  const alias = path.match(new RegExp(`^\\/trials\\/([^/]+)\\/${suffix}$`));
  if (alias) return decodeURIComponent(alias[1]);
  return undefined;
}

export async function dispatchModelMatcher(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ModelMatcherContext,
  path: string,
  method: string,
): Promise<boolean> {
  const runMatch =
    method === "POST" && (path === "/model-matcher/run" || path === "/trials/run");
  const statusJobId = matchJobSubpath(path, "status");
  const resultsJobId = matchJobSubpath(path, "results");
  const cancelJobId = matchJobSubpath(path, "cancel");

  if (!runMatch && !statusJobId && !resultsJobId && !cancelJobId) {
    return false;
  }

  if (runMatch) {
    return await handleModelMatcherRun(req, res, ctx);
  }
  if (method === "GET" && statusJobId) {
    return handleModelMatcherStatus(res, ctx, statusJobId);
  }
  if (method === "GET" && resultsJobId) {
    return handleModelMatcherResults(res, ctx, resultsJobId);
  }
  if (method === "POST" && cancelJobId) {
    return handleModelMatcherCancel(res, ctx, cancelJobId);
  }
  return false;
}

async function handleModelMatcherRun(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ModelMatcherContext,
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
    payload = parseModelMatcherSubmitPayload(body);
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
  const useLive = !explicitScenario && shouldRunLiveModelMatcher(ctx.config, payload);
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
    child.info({ scenario: scenarioName }, "live model matcher starting");
    void runLiveTrial({
      payload,
      registry: ctx.trialRegistry,
      abortSignal: entry.abort.signal,
      logger: child,
      chat: createProviderChatFn(ctx.config),
    }).catch((err) => {
      child.error({ err: (err as Error).message }, "live model matcher runner failed");
    });
  } else {
    child.info({ scenario: scenarioName }, "mock model matcher starting");
    void runMockTrial({
      payload,
      registry: ctx.trialRegistry,
      abortSignal: entry.abort.signal,
      logger: child,
      scenarioName,
    }).catch((err) => {
      child.error({ err: (err as Error).message }, "mock model matcher runner failed");
    });
  }

  return true;
}

function handleModelMatcherStatus(
  res: ServerResponse,
  ctx: ModelMatcherContext,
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

function handleModelMatcherResults(
  res: ServerResponse,
  ctx: ModelMatcherContext,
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

function handleModelMatcherCancel(
  res: ServerResponse,
  ctx: ModelMatcherContext,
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
