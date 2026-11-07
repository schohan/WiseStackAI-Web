import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { withRequestContext } from "../request-context";
import { createAppLogger } from "./logger";
import type { LogConfig } from "./log-config";
import { RotatingLogFile } from "./rotating-log-file";
import { SplunkLogStream } from "./splunk-log-stream";

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wisestack-logs-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("RotatingLogFile", () => {
  it("keeps only the configured number of files and caps each one", () => {
    const directory = tempDir();
    const stream = new RotatingLogFile({
      directory,
      fileName: "control-plane.log",
      maxBytes: 50,
      backupCount: 2,
    });
    const line = `${"x".repeat(40)}\n`;
    for (let index = 0; index < 8; index += 1) {
      stream.write(line);
    }
    const names = fs.readdirSync(directory).sort();
    expect(names).toEqual([
      "control-plane.log",
      "control-plane.log.1",
      "control-plane.log.2",
    ]);
    for (const name of names) {
      expect(fs.statSync(path.join(directory, name)).size).toBeLessThanOrEqual(50);
    }
  });
});

describe("workflow file logs", () => {
  it("writes a redacted JSON line with the workflow ids", async () => {
    const directory = tempDir();
    const config: LogConfig = {
      sink: "file",
      level: "info",
      file: {
        directory,
        fileName: "control-plane.log",
        maxBytes: 1_000_000,
        backupCount: 2,
      },
      splunk: {
        url: "https://splunk.example/services/collector/event",
        token: "unused",
        index: "main",
        source: "control-plane",
        sourcetype: "wisestack:workflow",
      },
    };
    const log = createAppLogger(config);
    log.info(
      {
        workflow: "evaluation",
        orgId: "org_1",
        userId: "user_1",
        jobId: "job_1",
        api_key: "sk-live",
      },
      "workflow_started",
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    const text = fs.readFileSync(path.join(directory, "control-plane.log"), "utf8");
    const row = JSON.parse(text) as {
      workflow: string;
      orgId: string;
      userId: string;
      jobId: string;
      api_key: string;
      msg: string;
      service: string;
    };
    expect(row.msg).toBe("workflow_started");
    expect(row.workflow).toBe("evaluation");
    expect(row.orgId).toBe("org_1");
    expect(row.userId).toBe("user_1");
    expect(row.jobId).toBe("job_1");
    expect(row.service).toBe("control-plane");
    expect(row.api_key).toBe("[redacted]");
    expect(text).not.toContain("sk-live");
  });

  it("writes the request id from the call and from the browser request", async () => {
    const directory = tempDir();
    const config: LogConfig = {
      sink: "file",
      level: "info",
      file: {
        directory,
        fileName: "control-plane.log",
        maxBytes: 1_000_000,
        backupCount: 2,
      },
      splunk: {
        url: "https://splunk.example/services/collector/event",
        token: "unused",
        index: "main",
        source: "control-plane",
        sourcetype: "wisestack:workflow",
      },
    };
    const log = createAppLogger(config);
    log.info(
      {
        action: "execution plane request",
        requestId: "sent-id",
        method: "POST",
        path: "/evals/run",
        params: { run_id: "run-1" },
      },
      "POST /evals/run requestId=sent-id",
    );
    await withRequestContext(async () => {
      log.info({ action: "browser request", path: "/api/orgs/1/evaluations" }, "GET /api/orgs/1/evaluations");
    }, "browser-id");
    await new Promise((resolve) => setTimeout(resolve, 30));
    const lines = fs
      .readFileSync(path.join(directory, "control-plane.log"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { requestId?: string; params?: { run_id?: string }; msg: string });
    expect(lines[0]?.requestId).toBe("sent-id");
    expect(lines[0]?.params).toEqual({ run_id: "run-1" });
    expect(lines[0]?.msg).toBe("POST /evals/run requestId=sent-id");
    expect(lines[1]?.requestId).toBe("browser-id");
  });
});

describe("SplunkLogStream", () => {
  it("posts the workflow event and keeps the token out of the body", async () => {
    const bodies: string[] = [];
    const headers: string[] = [];
    const stream = new SplunkLogStream(
      {
        url: "https://splunk.example:8088/services/collector/event",
        token: "super-secret-token",
        index: "wisestack",
        source: "control-plane",
        sourcetype: "wisestack:workflow",
      },
      async (_url, init) => {
        bodies.push(String(init?.body ?? ""));
        headers.push(new Headers(init?.headers).get("authorization") ?? "");
        return new Response("ok", { status: 200 });
      },
    );
    stream.write(
      `${JSON.stringify({
        msg: "workflow_started",
        workflow: "model_matcher",
        orgId: "org_2",
        jobId: "job_2",
      })}\n`,
    );
    await stream.flush();
    expect(headers).toEqual(["Splunk super-secret-token"]);
    expect(bodies[0]).not.toContain("super-secret-token");
    const payload = JSON.parse(bodies[0]) as {
      index: string;
      source: string;
      sourcetype: string;
      event: { workflow: string; orgId: string; jobId: string };
    };
    expect(payload.index).toBe("wisestack");
    expect(payload.source).toBe("control-plane");
    expect(payload.sourcetype).toBe("wisestack:workflow");
    expect(payload.event.workflow).toBe("model_matcher");
    expect(payload.event.orgId).toBe("org_2");
    expect(payload.event.jobId).toBe("job_2");
  });
});
