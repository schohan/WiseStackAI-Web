import { evaluationBackend } from "../../config";
import { executionPlaneFetch } from "../execution-plane-client/outbound";

export class ExecutionPlaneAdminError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ExecutionPlaneAdminError";
  }
}

export interface ExecutionPlaneHealth {
  status: string;
  scenarios?: number;
}

export interface ExecutionPlaneOverview {
  eval_jobs_total: number;
  eval_jobs_active: number;
  synthesis_jobs_total: number;
  synthesis_jobs_active: number;
  model_matcher_jobs_total?: number;
  model_matcher_jobs_active?: number;
  scenarios: string[];
  synthesis_mode?: "mock" | "live";
  inference_mode?: "mock" | "live";
}

export class ExecutionPlaneAdminClient {
  constructor(
    private readonly baseUrl = evaluationBackend.baseUrl,
    private readonly token = evaluationBackend.token,
  ) {}

  get url(): string {
    return this.baseUrl.replace(/\/$/, "");
  }

  async probeHealth(): Promise<{
    reachable: boolean;
    healthz: ExecutionPlaneHealth | null;
    readyz: ExecutionPlaneHealth | null;
    error?: string;
  }> {
    const base = this.url;
    try {
      const [healthRes, readyRes] = await Promise.all([
        executionPlaneFetch(`${base}/healthz`, { method: "GET", signal: AbortSignal.timeout(3000) }),
        executionPlaneFetch(`${base}/readyz`, { method: "GET", signal: AbortSignal.timeout(3000) }),
      ]);
      const healthz = healthRes.ok ? ((await healthRes.json()) as ExecutionPlaneHealth) : null;
      const readyz = readyRes.ok ? ((await readyRes.json()) as ExecutionPlaneHealth) : null;
      return { reachable: healthRes.ok || readyRes.ok, healthz, readyz };
    } catch (err) {
      return {
        reachable: false,
        healthz: null,
        readyz: null,
        error: err instanceof Error ? err.message : "unreachable",
      };
    }
  }

  async getOverview(): Promise<ExecutionPlaneOverview> {
    return this.request("GET", "/admin/overview");
  }

  async listEvalJobs(): Promise<{ jobs: Record<string, unknown>[]; total: number }> {
    return this.request("GET", "/admin/jobs/evals");
  }

  async getEvalJob(jobId: string): Promise<Record<string, unknown>> {
    return this.request("GET", `/admin/jobs/evals/${encodeURIComponent(jobId)}`);
  }

  async listSynthesisJobs(): Promise<{ jobs: Record<string, unknown>[]; total: number }> {
    return this.request("GET", "/admin/jobs/synthesis");
  }

  async getSynthesisJob(jobId: string): Promise<Record<string, unknown>> {
    return this.request("GET", `/admin/jobs/synthesis/${encodeURIComponent(jobId)}`);
  }

  async listModelMatcherJobs(): Promise<{ jobs: Record<string, unknown>[]; total: number }> {
    return this.request("GET", "/admin/jobs/model-matcher");
  }

  async getModelMatcherJob(jobId: string): Promise<Record<string, unknown>> {
    return this.request("GET", `/admin/jobs/model-matcher/${encodeURIComponent(jobId)}`);
  }

  /** Round-trip that preserves upstream HTTP status, including 4xx and 5xx. */
  async exchange(method: string, path: string, body?: unknown): Promise<ExecutionPlaneExchange> {
    return this.call(method, path, body, 20_000);
  }

  private async request<T>(method: string, path: string): Promise<T> {
    const exchange = await this.call(method, path, undefined, 10_000);
    if (exchange.status < 200 || exchange.status >= 300) {
      const parsed = exchange.body;
      const detail =
        typeof parsed === "object" && parsed && "detail" in parsed
          ? JSON.stringify((parsed as { detail: unknown }).detail)
          : exchange.text || `HTTP ${exchange.status}`;
      throw new ExecutionPlaneAdminError(detail, exchange.status);
    }
    return (exchange.body ?? {}) as T;
  }

  private async call(
    method: string,
    path: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<ExecutionPlaneExchange> {
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || path.includes("://")) {
      throw new ExecutionPlaneAdminError("Refusing to call a path outside the execution plane", 400);
    }
    const url = `${this.url}${path}`;
    const started = Date.now();
    let res: Response;
    try {
      res = await executionPlaneFetch(url, {
        method,
        token: this.token,
        headers: {
          accept: "application/json",
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new ExecutionPlaneAdminError(
        err instanceof Error ? err.message : "Execution plane unreachable",
        503,
      );
    }

    const text = await res.text().catch(() => "");
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text ? { raw: text } : null;
    }

    return {
      status: res.status,
      durationMs: Date.now() - started,
      body: parsed,
      text,
    };
  }
}

export interface ExecutionPlaneExchange {
  status: number;
  durationMs: number;
  body: unknown;
  /** Raw response text. Used for error messages. Not shown in the console. */
  text: string;
}
