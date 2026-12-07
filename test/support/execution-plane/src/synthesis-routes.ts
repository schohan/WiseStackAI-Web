import type { IncomingMessage, ServerResponse } from "node:http";
import { ContractValidationError } from "@contracts";
import type { MockConfig } from "./config";
import type { Logger } from "./logger";
import type { SynthesisJobRegistry } from "./synthesis-job-registry";
import { runMockSynthesis } from "./synthesis-runner";
import { parseSynthesisSubmitPayload } from "./synthesis-submit-payload";

interface SynthesisContext {
  config: MockConfig;
  synthesisRegistry: SynthesisJobRegistry;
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

export async function dispatchSynthesis(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: SynthesisContext,
  path: string,
  method: string,
): Promise<boolean> {
  const runMatch = method === "POST" && path === "/synthesis/run";
  const statusMatch = path.match(/^\/synthesis\/([^/]+)\/status$/);
  const resultsMatch = path.match(/^\/synthesis\/([^/]+)\/results$/);
  const cancelMatch = path.match(/^\/synthesis\/([^/]+)\/cancel$/);

  if (!runMatch && !statusMatch && !resultsMatch && !cancelMatch) {
    return false;
  }

  if (runMatch) {
    return await handleSynthesisRun(req, res, ctx);
  }

  if (method === "GET" && statusMatch) {
    return handleSynthesisStatus(res, ctx, decodeURIComponent(statusMatch[1]));
  }

  if (method === "GET" && resultsMatch) {
    return handleSynthesisResults(res, ctx, decodeURIComponent(resultsMatch[1]));
  }

  if (method === "POST" && cancelMatch) {
    return handleSynthesisCancel(res, ctx, decodeURIComponent(cancelMatch[1]));
  }

  return false;
}

async function handleSynthesisRun(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: SynthesisContext,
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
    payload = parseSynthesisSubmitPayload(body);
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

  const existing = ctx.synthesisRegistry.get(payload.job_id);
  if (
    existing &&
    existing.status !== "ready_for_review" &&
    existing.status !== "failed" &&
    existing.status !== "cancelled"
  ) {
    send(res, 409, { error: "job_already_active", job_id: payload.job_id });
    return true;
  }

  const entry = ctx.synthesisRegistry.register({
    jobId: payload.job_id,
    status: "queued",
    startedAt: Date.now(),
    request: payload,
  });

  send(res, 202, { job_id: payload.job_id, status: "queued", scenario: "mock" });

  const child = ctx.logger.child({ jobId: payload.job_id });
  child.info("mock synthesis starting");
  void runMockSynthesis({
    payload,
    registry: ctx.synthesisRegistry,
    abortSignal: entry.abort.signal,
    logger: child,
  }).catch((err) => {
    child.error({ err: (err as Error).message }, "mock synthesis runner failed");
  });

  return true;
}

function handleSynthesisStatus(
  res: ServerResponse,
  ctx: SynthesisContext,
  jobId: string,
): true {
  const entry = ctx.synthesisRegistry.get(jobId);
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

function handleSynthesisResults(
  res: ServerResponse,
  ctx: SynthesisContext,
  jobId: string,
): true {
  const entry = ctx.synthesisRegistry.get(jobId);
  if (!entry) {
    send(res, 404, { job_id: jobId, error: "not_found" });
    return true;
  }
  if (entry.status !== "ready_for_review") {
    send(res, 409, {
      job_id: jobId,
      status: entry.status,
      error: "results_not_ready",
    });
    return true;
  }
  if (entry.draftCriteria?.length) {
    send(res, 200, { job_id: jobId, status: "ready_for_review", draft_samples: [], draft_criteria: entry.draftCriteria });
    return true;
  }
  if (!entry.draftSamples) {
    send(res, 500, { job_id: jobId, error: "results_missing" });
    return true;
  }
  send(res, 200, {
    job_id: jobId,
    status: "ready_for_review",
    draft_samples: entry.draftSamples,
  });
  return true;
}

function handleSynthesisCancel(
  res: ServerResponse,
  ctx: SynthesisContext,
  jobId: string,
): true {
  const entry = ctx.synthesisRegistry.get(jobId);
  if (!entry) {
    send(res, 404, { job_id: jobId, error: "not_found" });
    return true;
  }
  const cancelled = ctx.synthesisRegistry.cancel(jobId);
  if (cancelled) {
    ctx.synthesisRegistry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
  }
  send(res, 200, { job_id: jobId, cancelled });
  return true;
}
