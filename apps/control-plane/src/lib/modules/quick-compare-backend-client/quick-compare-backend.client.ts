import type { ZodType } from "zod";
import { benchmarkBackend } from "../../config";
import { executionPlaneError } from "../execution-plane-client/error-body";
import { executionPlaneFetch } from "../execution-plane-client/outbound";
import type { QuickCompareRunResult } from "../cross-service-contracts/quick-compare-run-result";
import type { QuickCompareRunStatus } from "../cross-service-contracts/quick-compare-run-status";
import {
  QuickCompareBackendError,
  QuickCompareSubmitResponseSchema,
  type QuickCompareSubmitPayload,
  type QuickCompareSubmitResponse,
} from "./quick-compare-backend.schema";
import {
  QuickCompareRunResultSchema,
  QuickCompareRunStatusSchema,
} from "../cross-service-contracts";

export class QuickCompareBackendClient {
  constructor(
    private readonly baseUrl = benchmarkBackend.baseUrl,
    private readonly token = benchmarkBackend.token,
  ) {}

  async submitJob(payload: QuickCompareSubmitPayload): Promise<QuickCompareSubmitResponse> {
    return this.request("POST", "/quick-compare/run", payload, QuickCompareSubmitResponseSchema);
  }

  async getStatus(jobId: string): Promise<QuickCompareRunStatus> {
    return this.request(
      "GET",
      `/quick-compare/${encodeURIComponent(jobId)}/status`,
      undefined,
      QuickCompareRunStatusSchema,
    );
  }

  async getResults(jobId: string): Promise<QuickCompareRunResult> {
    return this.request(
      "GET",
      `/quick-compare/${encodeURIComponent(jobId)}/results`,
      undefined,
      QuickCompareRunResultSchema,
    );
  }

  async cancelJob(jobId: string): Promise<{ job_id: string; cancelled: boolean }> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/quick-compare/${encodeURIComponent(jobId)}/cancel`;
    const res = await executionPlaneFetch(url, {
      method: "POST",
      token: this.token,
      headers: { "content-type": "application/json" },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new QuickCompareBackendError(text || `Cancel failed (${res.status})`, res.status);
    }
    return (await res.json()) as { job_id: string; cancelled: boolean };
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown | undefined,
    schema: ZodType<T, unknown>,
  ): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, "")}${path}`;
    let res: Response;
    try {
      res = await executionPlaneFetch(url, {
        method,
        token: this.token,
        headers: { "content-type": "application/json" },
        ...(body !== undefined ? { body } : {}),
      });
    } catch (err) {
      const cause = err instanceof Error ? err : new Error(String(err));
      throw new QuickCompareBackendError(
        `Trial backend is not reachable at ${this.baseUrl}: ${cause.message}`,
        503,
        "backend_unreachable",
      );
    }

    const text = await res.text().catch(() => "");
    let parsed: unknown;
    try {
      parsed = text.length > 0 ? JSON.parse(text) : {};
    } catch {
      throw new QuickCompareBackendError(`Invalid JSON response (${res.status})`, res.status);
    }

    if (!res.ok) {
      const errBody = executionPlaneError(parsed);
      const issueHint =
        Array.isArray(errBody.issues) && errBody.issues.length > 0
          ? `: ${JSON.stringify(errBody.issues).slice(0, 500)}`
          : "";
      throw new QuickCompareBackendError(
        `${errBody.code ?? text ?? `Request failed (${res.status})`}${issueHint}`,
        res.status,
        errBody.code ?? errBody.contract,
      );
    }

    const result = schema.safeParse(parsed);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
      }));
      console.error("[quick-compare] invalid execution plane response", { url, issues });
      const hint = JSON.stringify(issues).slice(0, 500);
      throw new QuickCompareBackendError(
        `Response schema validation failed: ${hint}`,
        502,
        "invalid_response",
      );
    }
    return result.data;
  }
}
