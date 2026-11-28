import type {
  EvaluationResult,
  ExecutionStatusUpdate,
  TraceEvent,
} from "@contracts";
import type { Logger } from "./logger";

/**
 * Posts back to the Control Plane's `/api/internal/evaluations/:runId/*`
 * endpoints. Same bearer token as inbound auth.
 *
 * Failures are logged and swallowed; the orchestrator's StatusMonitor will
 * reconcile from its side. (A real Python service would retry with backoff;
 * for the mock, we keep it simple.)
 */
export class CallbackClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly logger: Logger,
  ) {}

  async postStatus(runId: string, update: ExecutionStatusUpdate): Promise<void> {
    await this.post(`/api/internal/evaluations/${encodeURIComponent(runId)}/status`, update);
  }

  async postTrace(runId: string, events: TraceEvent[]): Promise<void> {
    await this.post(
      `/api/internal/evaluations/${encodeURIComponent(runId)}/trace`,
      { events },
    );
  }

  async postResult(runId: string, result: EvaluationResult): Promise<void> {
    await this.post(`/api/internal/evaluations/${encodeURIComponent(runId)}/result`, result);
  }

  private async post(path: string, body: unknown): Promise<void> {
    const url = this.baseUrl.replace(/\/$/, "") + path;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        this.logger.warn(
          { url, status: res.status, body: await res.text().catch(() => "<unreadable>") },
          "callback rejected by Control Plane",
        );
      }
    } catch (err) {
      this.logger.warn({ url, err: (err as Error).message }, "callback transport failed");
    }
  }
}
