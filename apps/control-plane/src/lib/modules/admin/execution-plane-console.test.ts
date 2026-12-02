import { afterEach, describe, expect, it, vi } from "vitest";
import { ExecutionPlaneAdminClient } from "./execution-plane-admin.client";
import {
  CONSOLE_FLOWS,
  OPERATIONS,
  clipForHistory,
  getOperation,
  mintJobId,
  prepareInvoke,
  readJobIds,
  readJobStatus,
} from "./execution-plane-console";

const ROUTES: [string, string][] = [
  ["GET", "/healthz"],
  ["GET", "/readyz"],
  ["GET", "/metrics"],
  ["GET", "/openapi.json"],
  ["GET", "/docs"],
  ["GET", "/docs/oauth2-redirect"],
  ["GET", "/redoc"],
  ["HEAD", "/openapi.json"],
  ["HEAD", "/docs"],
  ["HEAD", "/docs/oauth2-redirect"],
  ["HEAD", "/redoc"],
  ["GET", "/admin/jobs/quick-compare"],
  ["GET", "/admin/jobs/quick-compare/{job_id}"],
  ["POST", "/quick-compare/run"],
  ["GET", "/quick-compare/{job_id}/status"],
  ["GET", "/quick-compare/{job_id}/results"],
  ["POST", "/quick-compare/{job_id}/cancel"],
  ["POST", "/evals/run"],
  ["GET", "/evals/{job_id}/status"],
  ["GET", "/evals/{job_id}/results"],
  ["GET", "/evals/{job_id}/trace"],
  ["POST", "/evals/{job_id}/cancel"],
  ["POST", "/synthesis/run"],
  ["GET", "/synthesis/{job_id}/status"],
  ["GET", "/synthesis/{job_id}/results"],
  ["POST", "/synthesis/{job_id}/cancel"],
  ["POST", "/quick-compare/run"],
  ["GET", "/quick-compare/{job_id}/status"],
  ["GET", "/quick-compare/{job_id}/results"],
  ["POST", "/quick-compare/{job_id}/cancel"],
  ["GET", "/admin/overview"],
  ["GET", "/admin/jobs/evals"],
  ["GET", "/admin/jobs/evals/{job_id}"],
  ["GET", "/admin/jobs/synthesis"],
  ["GET", "/admin/jobs/synthesis/{job_id}"],
  ["GET", "/admin/jobs/quick-compare"],
  ["GET", "/admin/jobs/quick-compare/{job_id}"],
];

describe("execution plane console catalog", () => {
  it("covers every execution-plane route once", () => {
    const covered = OPERATIONS.map((operation) => `${operation.method} ${operation.pathTemplate}`).sort();
    const expected = ROUTES.map(([method, path]) => `${method} ${path}`).sort();
    expect(covered).toEqual(expected);
    expect(new Set(OPERATIONS.map((operation) => operation.id)).size).toBe(OPERATIONS.length);
  });

  it("links flows and follow-ups to real operations", () => {
    for (const operation of OPERATIONS) {
      for (const followId of operation.followUpIds) {
        expect(getOperation(followId), followId).toBeDefined();
      }
    }
    for (const flow of CONSOLE_FLOWS) {
      for (const step of flow.steps) {
        const operation = getOperation(step.operationId);
        expect(operation, step.operationId).toBeDefined();
        if (step.projectId) {
          expect(operation?.projects.some((project) => project.id === step.projectId)).toBe(true);
        }
      }
    }
  });

  it("only substitutes declared path params", () => {
    for (const operation of OPERATIONS) {
      const names = [...operation.pathTemplate.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
      expect(names).toEqual(operation.pathParams.map((param) => param.name));
      if (operation.method === "GET") expect(operation.bodyKind).toBe("none");
    }
  });

  it("builds a safe path and rejects traversal", () => {
    expect(
      prepareInvoke({ operationId: "evals-status", pathParams: { job_id: "eval_abc-1" } }),
    ).toEqual({
      operationId: "evals-status",
      method: "GET",
      path: "/evals/eval_abc-1/status",
    });

    expect(() =>
      prepareInvoke({ operationId: "evals-status", pathParams: { job_id: "." } }),
    ).toThrow(/may only contain/);
    expect(() => prepareInvoke({ operationId: "evals-status", pathParams: {} })).toThrow(/required/);
    expect(() => prepareInvoke({ operationId: "nope" })).toThrow(/Unknown operation/);
  });

  it("requires a JSON object body only for submit routes", () => {
    expect(() => prepareInvoke({ operationId: "evals-run", body: [] })).toThrow(/JSON object/);
    const prepared = prepareInvoke({
      operationId: "evals-run",
      body: { run_id: "eval_1", dataset: { samples: [] } },
    });
    expect(prepared.path).toBe("/evals/run");
    expect(prepared.body).toMatchObject({ run_id: "eval_1" });
  });

  it("mints ids that projects and list responses can round-trip", () => {
    const id = mintJobId("eval");
    expect(id.startsWith("eval_")).toBe(true);
    for (const operation of OPERATIONS) {
      for (const project of operation.projects) {
        const body = project.build();
        expect(body).toEqual(expect.any(Object));
        expect(Array.isArray(body)).toBe(false);
      }
    }
    expect(readJobIds({ jobs: [{ job_id: "a" }, { job_id: "a" }, { job_id: "b" }] })).toEqual(["a", "b"]);
    expect(readJobStatus({ status: "completed" })).toBe("completed");
  });

  it("clips oversized history payloads", () => {
    const small = clipForHistory({ ok: true }, 100);
    expect(small).toEqual({ ok: true });
    const large = clipForHistory({ blob: "x".repeat(500) }, 40);
    expect(large).toMatchObject({ truncated: true });
  });
});

describe("ExecutionPlaneAdminClient.exchange", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns upstream status and body without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 })),
    );
    const client = new ExecutionPlaneAdminClient("http://plane.test", "token");
    const exchange = await client.exchange("GET", "/evals/missing/status");
    expect(exchange.status).toBe(404);
    expect(exchange.body).toEqual({ error: "not_found" });
    expect(fetch).toHaveBeenCalledWith(
      "http://plane.test/evals/missing/status",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("refuses paths that could leave the service", async () => {
    const client = new ExecutionPlaneAdminClient("http://plane.test", "token");
    await expect(client.exchange("GET", "http://evil.test/healthz")).rejects.toThrow(/outside/);
    await expect(client.exchange("GET", "/evals/../../secret")).rejects.toThrow(/outside/);
  });
});
