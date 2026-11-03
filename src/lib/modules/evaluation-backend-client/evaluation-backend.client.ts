import { evaluationBackend } from "../../config";
import { executionPlaneError } from "../execution-plane-client/error-body";
import { evaluationTrace } from "../../features/evaluations/workflows/runs/evaluation-trace";
import type { EvalSubmitPayload } from "./build-submit-payload";
import {
  EvalJobResultsResponseSchema,
  EvalJobStatusResponseSchema,
  EvalSubmitResponseSchema,
  EvaluationBackendError,
  type EvalJobResultsResponse,
  type EvalJobStatusResponse,
  type EvalSubmitResponse,
} from "./evaluation-backend.schema";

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

export class EvaluationBackendClient {
  constructor(
    private readonly baseUrl = evaluationBackend.baseUrl,
    private readonly token = evaluationBackend.token,
  ) {}

  async submitRun(payload: EvalSubmitPayload): Promise<EvalSubmitResponse> {
    const log = evaluationTrace("backend.submitRun", {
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
    const log = evaluationTrace("backend.getStatus", { jobId });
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
    const log = evaluationTrace("backend.getResults", { jobId });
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
    const log = evaluationTrace("backend.cancelRun", { jobId });
    const url = `${this.baseUrl.replace(/\/$/, "")}/evals/${encodeURIComponent(jobId)}/cancel`;
    log.info({ url }, "POST /evals/:jobId/cancel");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.token}`,
          "content-type": "application/json",
        },
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        log.warn({ status: res.status, body: text }, "cancel rejected");
        throw new EvaluationBackendError(
          text || `Cancel failed (${res.status})`,
          res.status,
        );
      }
      const body = (await res.json()) as { job_id: string; cancelled: boolean };
      log.info({ cancelled: body.cancelled }, "cancel response");
      return body;
    } catch (err) {
      if (err instanceof EvaluationBackendError) throw err;
      throw this.wrapTransportError("POST", url, err, log);
    }
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown | undefined,
    schema: { safeParse: (input: unknown) => { success: boolean; data?: T; error?: unknown } },
    log: ReturnType<typeof evaluationTrace>,
  ): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, "")}${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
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
        "evaluation backend error response",
      );
      throw new EvaluationBackendError(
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
        "invalid evaluation backend response",
      );
      throw new EvaluationBackendError(
        "Invalid response from evaluation backend",
        502,
        "invalid_response",
      );
    }

    log.debug({ status: res.status, url }, "evaluation backend ok");
    return parsed.data as T;
  }

  private wrapTransportError(
    method: string,
    url: string,
    err: unknown,
    log: ReturnType<typeof evaluationTrace>,
  ): EvaluationBackendError {
    const cause = err instanceof Error ? err : new Error(String(err));
    const isRefused =
      cause.message.includes("ECONNREFUSED") ||
      cause.message.includes("fetch failed") ||
      (cause as NodeJS.ErrnoException).code === "ECONNREFUSED";

    const message = isRefused
      ? `Evaluation backend is not reachable at ${this.baseUrl}. Start it with: pnpm mock:execution-plane (or pnpm dev:full)`
      : `Evaluation backend request failed: ${cause.message}`;

    log.error(
      {
        method,
        url,
        baseUrl: this.baseUrl,
        err: cause.message,
        code: (cause as NodeJS.ErrnoException).code,
      },
      "evaluation backend transport error",
    );

    return new EvaluationBackendError(message, 503, isRefused ? "backend_unreachable" : "transport_error");
  }
}
