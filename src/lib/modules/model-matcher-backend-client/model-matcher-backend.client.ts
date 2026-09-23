import { evaluationBackend } from "../../config";
import type { TrialRunResult } from "../cross-service-contracts/trial-run-result";
import type { TrialRunStatus } from "../cross-service-contracts/trial-run-status";
import {
  TrialBackendError,
  TrialSubmitResponseSchema,
  type TrialSubmitPayload,
  type TrialSubmitResponse,
} from "./trial-backend.schema";
import {
  TrialRunResultSchema,
  TrialRunStatusSchema,
} from "../cross-service-contracts";

export class TrialBackendClient {
  constructor(
    private readonly baseUrl = evaluationBackend.baseUrl,
    private readonly token = evaluationBackend.token,
  ) {}

  async submitJob(payload: TrialSubmitPayload): Promise<TrialSubmitResponse> {
    return this.request("POST", "/trials/run", payload, TrialSubmitResponseSchema);
  }

  async getStatus(jobId: string): Promise<TrialRunStatus> {
    return this.request(
      "GET",
      `/trials/${encodeURIComponent(jobId)}/status`,
      undefined,
      TrialRunStatusSchema,
    );
  }

  async getResults(jobId: string): Promise<TrialRunResult> {
    return this.request(
      "GET",
      `/trials/${encodeURIComponent(jobId)}/results`,
      undefined,
      TrialRunResultSchema,
    );
  }

  async cancelJob(jobId: string): Promise<{ job_id: string; cancelled: boolean }> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/trials/${encodeURIComponent(jobId)}/cancel`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.token}`,
        "content-type": "application/json",
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new TrialBackendError(text || `Cancel failed (${res.status})`, res.status);
    }
    return (await res.json()) as { job_id: string; cancelled: boolean };
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown | undefined,
    schema: { safeParse: (input: unknown) => { success: boolean; data?: T; error?: unknown } },
  ): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, "")}${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          "content-type": "application/json",
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err) {
      const cause = err instanceof Error ? err : new Error(String(err));
      throw new TrialBackendError(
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
      throw new TrialBackendError(`Invalid JSON response (${res.status})`, res.status);
    }

    if (!res.ok) {
      const errObj = parsed as { error?: string; issues?: unknown; contract?: string };
      const issueHint =
        Array.isArray(errObj.issues) && errObj.issues.length > 0
          ? `: ${JSON.stringify(errObj.issues).slice(0, 500)}`
          : "";
      throw new TrialBackendError(
        `${errObj.error ?? text ?? `Request failed (${res.status})`}${issueHint}`,
        res.status,
        errObj.contract,
      );
    }

    const result = schema.safeParse(parsed);
    if (!result.success) {
      throw new TrialBackendError("Response schema validation failed", res.status, "invalid_response");
    }
    return result.data as T;
  }
}
