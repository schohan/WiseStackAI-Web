import type { ZodType, ZodTypeDef } from "zod";
import { evaluationBackend } from "../../config";
import { executionPlaneError } from "../execution-plane-client/error-body";
import { executionPlaneFetch } from "../execution-plane-client/outbound";
import type { ModelMatcherRunResult } from "../cross-service-contracts/model-matcher-run-result";
import type { ModelMatcherRunStatus } from "../cross-service-contracts/model-matcher-run-status";
import {
  ModelMatcherBackendError,
  ModelMatcherSubmitResponseSchema,
  type ModelMatcherSubmitPayload,
  type ModelMatcherSubmitResponse,
} from "./model-matcher-backend.schema";
import {
  ModelMatcherRunResultSchema,
  ModelMatcherRunStatusSchema,
} from "../cross-service-contracts";

export class ModelMatcherBackendClient {
  constructor(
    private readonly baseUrl = evaluationBackend.baseUrl,
    private readonly token = evaluationBackend.token,
  ) {}

  async submitJob(payload: ModelMatcherSubmitPayload): Promise<ModelMatcherSubmitResponse> {
    return this.request("POST", "/model-matcher/run", payload, ModelMatcherSubmitResponseSchema);
  }

  async getStatus(jobId: string): Promise<ModelMatcherRunStatus> {
    return this.request(
      "GET",
      `/model-matcher/${encodeURIComponent(jobId)}/status`,
      undefined,
      ModelMatcherRunStatusSchema,
    );
  }

  async getResults(jobId: string): Promise<ModelMatcherRunResult> {
    return this.request(
      "GET",
      `/model-matcher/${encodeURIComponent(jobId)}/results`,
      undefined,
      ModelMatcherRunResultSchema,
    );
  }

  async cancelJob(jobId: string): Promise<{ job_id: string; cancelled: boolean }> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/model-matcher/${encodeURIComponent(jobId)}/cancel`;
    const res = await executionPlaneFetch(url, {
      method: "POST",
      token: this.token,
      headers: { "content-type": "application/json" },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ModelMatcherBackendError(text || `Cancel failed (${res.status})`, res.status);
    }
    return (await res.json()) as { job_id: string; cancelled: boolean };
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown | undefined,
    schema: ZodType<T, ZodTypeDef, unknown>,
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
      throw new ModelMatcherBackendError(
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
      throw new ModelMatcherBackendError(`Invalid JSON response (${res.status})`, res.status);
    }

    if (!res.ok) {
      const errBody = executionPlaneError(parsed);
      const issueHint =
        Array.isArray(errBody.issues) && errBody.issues.length > 0
          ? `: ${JSON.stringify(errBody.issues).slice(0, 500)}`
          : "";
      throw new ModelMatcherBackendError(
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
      console.error("[model-matcher] invalid execution plane response", { url, issues });
      const hint = JSON.stringify(issues).slice(0, 500);
      throw new ModelMatcherBackendError(
        `Response schema validation failed: ${hint}`,
        502,
        "invalid_response",
      );
    }
    return result.data;
  }
}
