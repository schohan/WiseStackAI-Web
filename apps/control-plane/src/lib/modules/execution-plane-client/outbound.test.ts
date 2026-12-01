import { afterEach, describe, expect, it, vi } from "vitest";
import { withRequestContext } from "../../request-context";
import { logger } from "../../shared/logger";
import { BenchmarkBackendClient } from "../benchmark-backend-client/benchmark-backend.client";
import { ExecutionPlaneAdminClient } from "../admin/execution-plane-admin.client";
import {
  EXECUTION_PLANE_REQUEST_ID_HEADER,
  executionPlaneFetch,
  redactRequestParams,
} from "./outbound";

describe("redactRequestParams", () => {
  it("removes nested credentials and keeps the rest of the body", () => {
    const params = redactRequestParams({
      run_id: "run-1",
      agent_config: { api_key: "sk-live", organization_id: "org-1" },
      models: [{ model_id: "m1", api_key: "sk-other" }],
    }) as {
      run_id: string;
      agent_config: { api_key: string; organization_id: string };
      models: Array<{ model_id: string; api_key: string }>;
    };
    expect(params.run_id).toBe("run-1");
    expect(params.agent_config.organization_id).toBe("org-1");
    expect(params.agent_config.api_key).toBe("[redacted]");
    expect(params.models[0]?.api_key).toBe("[redacted]");
    expect(JSON.stringify(params)).not.toContain("sk-live");
    expect(JSON.stringify(params)).not.toContain("sk-other");
  });
});

describe("executionPlaneFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("writes the browser request id and the request params, and sends that id", async () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined as never);
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    await withRequestContext(async () => {
      const response = await executionPlaneFetch("http://plane.test/evals/run?draft=1", {
        method: "POST",
        token: "service-token",
        body: { run_id: "run-1", agent_config: { api_key: "sk-live" } },
      });
      expect(response.status).toBe(202);
    }, "browser-request-1");

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get(EXECUTION_PLANE_REQUEST_ID_HEADER)).toBe("browser-request-1");
    expect(headers.get("authorization")).toBe("Bearer service-token");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toContain("sk-live");

    const requestLog = info.mock.calls.find((call) => call[1] === "POST /evals/run requestId=browser-request-1");
    expect(requestLog?.[0]).toMatchObject({
      action: "execution plane request",
      requestId: "browser-request-1",
      method: "POST",
      path: "/evals/run",
      params: { run_id: "run-1", agent_config: { api_key: "[redacted]" } },
    });
    expect(JSON.stringify(requestLog?.[0])).not.toContain("sk-live");

    const responseLog = info.mock.calls.find(
      (call) => call[1] === "POST /evals/run 202 requestId=browser-request-1",
    );
    expect(responseLog?.[0]).toMatchObject({
      action: "execution plane response",
      requestId: "browser-request-1",
      status: 202,
    });
  });

  it("sends a new id when the call is outside a browser request", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined as never);
    vi.spyOn(logger, "error").mockImplementation(() => undefined as never);
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => {
      throw new Error("connect ECONNREFUSED");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      executionPlaneFetch("http://plane.test/evals/job-1/status", { method: "GET" }),
    ).rejects.toThrow(/ECONNREFUSED/);

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    const sent = headers.get(EXECUTION_PLANE_REQUEST_ID_HEADER);
    expect(sent).toMatch(/^[0-9a-f-]{36}$/i);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: sent,
        method: "GET",
        path: "/evals/job-1/status",
        params: {},
      }),
      `GET /evals/job-1/status failed requestId=${sent}`,
    );
  });
});

describe("execution plane clients send the active request id", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("puts the browser request id on benchmark and admin calls", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined as never);
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (String(url).endsWith("/status")) {
        return new Response(
          JSON.stringify({
            job_id: "job-1",
            status: "running",
            progress: 0.5,
            message: "evaluating",
            started_at: "2026-10-22T17:05:17.086040+00:00",
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await withRequestContext(async () => {
      await new BenchmarkBackendClient("http://plane.test", "token").getStatus("job-1");
      await new ExecutionPlaneAdminClient("http://plane.test", "token").exchange(
        "POST",
        "/evals/run",
        { run_id: "run-9" },
      );
    }, "trace-from-browser");

    const sent = fetchMock.mock.calls.map((call) =>
      new Headers(call[1]?.headers).get(EXECUTION_PLANE_REQUEST_ID_HEADER),
    );
    expect(sent).toEqual(["trace-from-browser", "trace-from-browser"]);
    const submit = fetchMock.mock.calls[1];
    expect(submit?.[0]).toBe("http://plane.test/evals/run");
    expect(submit?.[1]?.body).toBe(JSON.stringify({ run_id: "run-9" }));
  });
});
