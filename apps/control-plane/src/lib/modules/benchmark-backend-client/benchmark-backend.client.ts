import { benchmarkBackend } from "../../config";
import { executionPlaneError } from "../execution-plane-client/error-body";
import { executionPlaneFetch } from "../execution-plane-client/outbound";
import { benchmarkTrace } from "../../features/benchmarks/workflows/runs/benchmark-trace";
import type { EvalSubmitPayload } from "./build-submit-payload";
import {
  EvalJobResultsResponseSchema,
  EvalJobStatusResponseSchema,
  EvalSubmitResponseSchema,
  BenchmarkBackendError,
  type EvalJobResultsResponse,
  type EvalJobStatusResponse,
  type EvalSubmitResponse,
} from "./benchmark-backend.schema";

function zodIssueSample(error: unknown): {
  count: number;
  sample: Array<{ path: unknown; message: string }>;
} {
  if (!error || typeof error !== "object" || !("issues" in error)) {
    return { count: 0, sample: [] };
  }
  const issues = (error as { issues?: unknown }).issues;
  if (!Array.isArray(issues)) return { count: 0, sample: [] };
  return {
    count: issues.length,
    sample: issues.slice(0, 5).map((issue) => {
      const row = issue as { path?: unknown; message?: unknown };
      return {
        path: row.path,
        message: typeof row.message === "string" ? row.message : "Invalid value",
      };
    }),
  };
}

export class BenchmarkBackendClient {
  constructor(
    private readonly baseUrl = benchmarkBackend.baseUrl,
    private readonly token = benchmarkBackend.token,
  ) {}

  async submitRun(payload: EvalSubmitPayload): Promise<EvalSubmitResponse> {
    const log = benchmarkTrace("backend.submitRun", {
      jobId: payload.run_id,
      orgId: payload.agent_config.organization_id,
    });
    log.info(
      {
        baseUrl: this.baseUrl,
        modelCount: payload.model_ids.length,
        sampleCount: payload.dataset.samples?.length,
        scenario: (payload.eval_config.metadata as Record<string, unknown> | undefined)
          ?.mock_scenario,
      },
      "POST /evals/run",
    );
    return this.request("POST", "/evals/run", payload, EvalSubmitResponseSchema, log);
  }

  async getStatus(jobId: string): Promise<EvalJobStatusResponse> {
    const log = benchmarkTrace("backend.getStatus", { jobId });
    log.debug({ baseUrl: this.baseUrl }, "GET /evals/:jobId/status");
    return this.request(
      "GET",
      `/evals/${encodeURIComponent(jobId)}/status`,
      undefined,
      EvalJobStatusResponseSchema,
      log,
    );
  }

  async getResults(jobId: string): Promise<EvalJobResultsResponse> {
    const log = benchmarkTrace("backend.getResults", { jobId });
    log.debug({ baseUrl: this.baseUrl }, "GET /evals/:jobId/results");
    return this.request(
      "GET",
      `/evals/${encodeURIComponent(jobId)}/results`,
      undefined,
      EvalJobResultsResponseSchema,
      log,
    );
  }

  async cancelRun(jobId: string): Promise<{ job_id: string; cancelled: boolean }> {
    const log = benchmarkTrace("backend.cancelRun", { jobId });
    const url = `${this.baseUrl.replace(/\/$/, "")}/evals/${encodeURIComponent(jobId)}/cancel`;
    log.info({ url }, "POST /evals/:jobId/cancel");
    try {
      const res = await executionPlaneFetch(url, {
        method: "POST",
        token: this.token,
        headers: { "content-type": "application/json" },
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        log.warn({ status: res.status, body: text }, "cancel rejected");
        throw new BenchmarkBackendError(
          text || `Cancel failed (${res.status})`,
          res.status,
        );
      }
      const body = (await res.json()) as { job_id: string; cancelled: boolean };
      log.info({ cancelled: body.cancelled }, "cancel response");
      return body;
    } catch (err) {
      if (err instanceof BenchmarkBackendError) throw err;
      throw this.wrapTransportError("POST", url, err, log);
    }
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown | undefined,
    schema: { safeParse: (input: unknown) => { success: boolean; data?: T; error?: unknown } },
    log: ReturnType<typeof benchmarkTrace>,
  ): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, "")}${path}`;
    let res: Response;
    try {
      res = await executionPlaneFetch(url, {
        method,
        token: this.token,
        ...(body !== undefined ? { body } : {}),
      });
    } catch (err) {
      throw this.wrapTransportError(method, url, err, log);
    }

    const rawText = await res.text().catch(() => "");
    let raw: unknown = {};
    if (rawText.length > 0) {
      try {
        raw = JSON.parse(rawText);
      } catch {
        raw = { raw: rawText.slice(0, 500) };
      }
    }

    if (!res.ok) {
      const errBody = executionPlaneError(raw);
      log.warn(
        { status: res.status, url, contract: errBody.contract, issues: errBody.issues, body: raw },
        "benchmark backend error response",
      );
      throw new BenchmarkBackendError(
        errBody.code ?? `Backend request failed (${res.status})`,
        res.status,
        errBody.code,
        errBody.issues ?? raw,
      );
    }

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const issues = zodIssueSample(parsed.error);
      log.error(
        { url, issueCount: issues.count, issues: issues.sample },
        "invalid benchmark backend response",
      );
      throw new BenchmarkBackendError(
        "Invalid response from benchmark backend",
        502,
        "invalid_response",
      );
    }

    log.debug({ status: res.status, url }, "benchmark backend ok");
    return parsed.data as T;
  }

  private wrapTransportError(
    method: string,
    url: string,
    err: unknown,
    log: ReturnType<typeof benchmarkTrace>,
  ): BenchmarkBackendError {
    const cause = err instanceof Error ? err : new Error(String(err));
    const isRefused =
      cause.message.includes("ECONNREFUSED") ||
      cause.message.includes("fetch failed") ||
      (cause as NodeJS.ErrnoException).code === "ECONNREFUSED";

    const message = isRefused
      ? `Benchmark backend is not reachable at ${this.baseUrl}. Start it with: pnpm mock:execution-plane (or pnpm dev:full)`
      : `Benchmark backend request failed: ${cause.message}`;

    log.error(
      {
        method,
        url,
        baseUrl: this.baseUrl,
        err: cause.message,
        code: (cause as NodeJS.ErrnoException).code,
      },
      "benchmark backend transport error",
    );

    return new BenchmarkBackendError(message, 503, isRefused ? "backend_unreachable" : "transport_error");
  }
}
