import { evaluationBackend } from "../../config";
import { executionPlaneError } from "../execution-plane-client/error-body";
import { executionPlaneFetch } from "../execution-plane-client/outbound";
import {
  GoldenSynthesisResultSchema,
  GoldenSynthesisStatusSchema,
  SynthesisBackendError,
  SynthesisSubmitResponseSchema,
  type SynthesisSubmitPayload,
  type SynthesisSubmitResponse,
} from "./synthesis-backend.schema";
import type { GoldenSynthesisResult } from "../cross-service-contracts/golden-synthesis-result";
import type { GoldenSynthesisStatus } from "../cross-service-contracts/golden-synthesis-status";

export class SynthesisBackendClient {
  constructor(
    private readonly baseUrl = evaluationBackend.baseUrl,
    private readonly token = evaluationBackend.token,
  ) {}

  async submitJob(payload: SynthesisSubmitPayload): Promise<SynthesisSubmitResponse> {
    return this.request(
      "POST",
      "/synthesis/run",
      payload,
      SynthesisSubmitResponseSchema,
    );
  }

  async getStatus(jobId: string): Promise<GoldenSynthesisStatus> {
    return this.request(
      "GET",
      `/synthesis/${encodeURIComponent(jobId)}/status`,
      undefined,
      GoldenSynthesisStatusSchema,
    );
  }

  async getResults(jobId: string): Promise<GoldenSynthesisResult> {
    return this.request(
      "GET",
      `/synthesis/${encodeURIComponent(jobId)}/results`,
      undefined,
      GoldenSynthesisResultSchema,
    );
  }

  async cancelJob(jobId: string): Promise<{ job_id: string; cancelled: boolean }> {
    const url = `${this.baseUrl.replace(/\/$/, "")}/synthesis/${encodeURIComponent(jobId)}/cancel`;
    const res = await executionPlaneFetch(url, {
      method: "POST",
      token: this.token,
      headers: { "content-type": "application/json" },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new SynthesisBackendError(text || `Cancel failed (${res.status})`, res.status);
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
    const res = await executionPlaneFetch(url, {
      method,
      token: this.token,
      headers: { "content-type": "application/json" },
      ...(body !== undefined ? { body } : {}),
    });

    const text = await res.text().catch(() => "");
    let parsed: unknown;
    try {
      parsed = text.length > 0 ? JSON.parse(text) : {};
    } catch {
      throw new SynthesisBackendError(`Invalid JSON response (${res.status})`, res.status);
    }

    if (!res.ok) {
      const errBody = executionPlaneError(parsed);
      throw new SynthesisBackendError(
        errBody.code ?? text ?? `Request failed (${res.status})`,
        res.status,
        errBody.code,
      );
    }

    const result = schema.safeParse(parsed);
    if (!result.success) {
      throw new SynthesisBackendError("Response schema validation failed", res.status);
    }
    return result.data as T;
  }
}
