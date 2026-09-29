import { evaluationBackend } from "../../config";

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
        fetch(`${base}/healthz`, { signal: AbortSignal.timeout(3000) }),
        fetch(`${base}/readyz`, { signal: AbortSignal.timeout(3000) }),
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

  private async request<T>(method: string, path: string): Promise<T> {
    const url = `${this.url}${path}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          "content-type": "application/json",
        },
        signal: AbortSignal.timeout(10000),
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
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      const detail =
        typeof parsed === "object" && parsed && "detail" in parsed
          ? JSON.stringify((parsed as { detail: unknown }).detail)
          : text || `HTTP ${res.status}`;
      throw new ExecutionPlaneAdminError(detail, res.status);
    }

    return parsed as T;
  }
}
