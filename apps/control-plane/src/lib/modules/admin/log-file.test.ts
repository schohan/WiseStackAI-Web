import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { logDirectoryNotice, logSourcesFromEnv, queryLogFiles, type LogSource } from "./log-file";

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wisestack-log-view-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function source(directory: string, fileName = "control-plane.log"): LogSource {
  return { label: "control-plane", directory, fileName };
}

function writeLines(directory: string, fileName: string, lines: unknown[]): void {
  const text = lines.map((line) => (typeof line === "string" ? line : JSON.stringify(line))).join("\n");
  fs.writeFileSync(path.join(directory, fileName), `${text}\n`);
}

describe("queryLogFiles", () => {
  it("reads pino and structlog lines and filters by tenant, user, action, and time", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      {
        level: 30,
        time: Date.parse("2026-11-06T12:00:00Z"),
        service: "control-plane",
        orgId: "org-a",
        userId: "user-a",
        workflow: "synthesis",
        step: "service.createJob",
        msg: "submitting synthesis job",
      },
      {
        level: "error",
        timestamp: "2026-11-06T13:00:00.000Z",
        service: "execution-plane",
        org_id: "org-b",
        user_id: "user-b",
        workflow: "evaluation",
        phase: "run",
        event: "workflow_finished",
        job_id: "job-b",
        error_message: "provider timed out",
      },
      {
        level: 30,
        time: Date.parse("2026-11-06T14:00:00Z"),
        orgId: "org-a",
        userId: "user-c",
        msg: "workflow_started",
        step: "service.submitTrialJob",
      },
      {
        level: 30,
        time: Date.parse("2026-11-06T15:00:00Z"),
        msg: "GET /api/orgs/[orgId]/dashboard",
        params: { orgId: "org-nested", userId: "user-nested" },
      },
    ]);

    const tenant = queryLogFiles({
      sources: [source(directory)],
      tenant: "org-a",
      sort: "time",
      order: "asc",
    });
    expect(tenant.total).toBe(2);
    expect(tenant.entries.map((entry) => entry.action)).toEqual([
      "submitting synthesis job",
      "workflow_started",
    ]);
    expect(tenant.entries[0]?.service).toBe("control-plane");
    expect(tenant.entries[0]?.step).toBe("service.createJob");

    const user = queryLogFiles({ sources: [source(directory)], user: "user-b" });
    expect(user.entries.map((entry) => entry.action)).toEqual(["workflow_finished"]);
    expect(user.entries[0]?.message).toBe("provider timed out");
    expect(user.entries[0]?.level).toBe("error");
    expect(user.entries[0]?.jobId).toBe("job-b");

    const action = queryLogFiles({ sources: [source(directory)], action: "ACCEPT" });
    expect(action.total).toBe(0);
    const phase = queryLogFiles({ sources: [source(directory)], action: "run" });
    expect(phase.entries.map((entry) => entry.tenant)).toEqual(["org-b"]);

    const window = queryLogFiles({
      sources: [source(directory)],
      from: new Date("2026-11-06T12:30:00Z"),
      to: new Date("2026-11-06T13:30:00Z"),
    });
    expect(window.entries.map((entry) => entry.user)).toEqual(["user-b"]);

    const nested = queryLogFiles({ sources: [source(directory)], tenant: "org-nested", user: "user-nested" });
    expect(nested.entries.map((entry) => entry.action)).toEqual(["GET /api/orgs/[orgId]/dashboard"]);
    expect(nested.entries[0]?.params).toEqual({ orgId: "org-nested", userId: "user-nested" });
  });

  it("shows the evaluation provider detail when searching by run id", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [{
      level: 50,
      time: 1,
      service: "control-plane",
      msg: "evaluation run failed",
      detail: "Provider request failed (404): ZDR violation",
      jobId: "run-1",
      requestId: "callback-1",
    }]);

    const result = queryLogFiles({ sources: [source(directory)], q: "run-1", level: "error" });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.message).toBe("Provider request failed (404): ZDR violation");
  });

  it("finds an execution-plane call by the request id and shows its params", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      {
        level: 30,
        time: 1,
        service: "control-plane",
        action: "execution plane request",
        msg: "POST /evals/run requestId=trace-1",
        requestId: "trace-1",
        method: "POST",
        path: "/evals/run",
        params: { run_id: "run-1", agent_config: { api_key: "sk-live" } },
      },
    ]);
    const result = queryLogFiles({ sources: [source(directory)], q: "trace-1" });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.requestId).toBe("trace-1");
    expect(result.entries[0]?.message).toBe("POST /evals/run requestId=trace-1");
    expect(result.entries[0]?.params).toEqual({
      run_id: "run-1",
      agent_config: { api_key: "[redacted]" },
    });
    const byParam = queryLogFiles({ sources: [source(directory)], q: "run-1" });
    expect(byParam.entries).toHaveLength(1);
    expect(result.entries[0]?.jobId).toBe("run-1");
  });

  it("filters to one request id and keeps job lines that have no request id", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      {
        level: 30,
        time: 1,
        action: "execution plane request",
        msg: "POST /evals/run requestId=trace-1",
        requestId: "trace-1",
        params: { run_id: "run-1" },
      },
      {
        level: 30,
        time: 2,
        requestId: "trace-2",
        msg: "other request on the same job",
        job_id: "run-1",
      },
      {
        level: 30,
        time: 3,
        action: "workflow_step",
        msg: "worker step",
        run_id: "run-1",
      },
      {
        level: 30,
        time: 4,
        requestId: "trace-1",
        msg: "POST /evals/run 200 requestId=trace-1",
        action: "execution plane response",
      },
      {
        level: 30,
        time: 5,
        msg: "mentions requestId=trace-1 but is another call",
        requestId: "trace-9",
      },
    ]);

    const result = queryLogFiles({
      sources: [source(directory)],
      requestId: "TRACE-1",
      sort: "time",
      order: "asc",
    });
    expect(result.entries.map((entry) => entry.message)).toEqual([
      "POST /evals/run requestId=trace-1",
      "worker step",
      "POST /evals/run 200 requestId=trace-1",
    ]);
    expect(result.entries[0]?.jobId).toBe("run-1");
  });

  it("sorts by tenant, user, action, and level, keeping blanks last", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      { level: 30, time: 300, orgId: "b", userId: "u2", msg: "beta" },
      { level: 50, time: 200, orgId: "a", userId: "u1", msg: "alpha" },
      { level: 40, time: 100, msg: "plain" },
    ]);

    const byTenant = queryLogFiles({ sources: [source(directory)], sort: "tenant", order: "asc" });
    expect(byTenant.entries.map((entry) => entry.tenant)).toEqual(["a", "b", null]);

    const byTenantDesc = queryLogFiles({ sources: [source(directory)], sort: "tenant", order: "desc" });
    expect(byTenantDesc.entries.map((entry) => entry.tenant)).toEqual(["b", "a", null]);

    const byUser = queryLogFiles({ sources: [source(directory)], sort: "user", order: "asc" });
    expect(byUser.entries.map((entry) => entry.user)).toEqual(["u1", "u2", null]);

    const byAction = queryLogFiles({ sources: [source(directory)], sort: "action", order: "desc" });
    expect(byAction.entries.map((entry) => entry.action)).toEqual(["plain", "beta", "alpha"]);

    const byLevel = queryLogFiles({ sources: [source(directory)], sort: "level", order: "desc" });
    expect(byLevel.entries.map((entry) => entry.level)).toEqual(["error", "warn", "info"]);
  });

  it("redacts secret fields and token-shaped text", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      {
        level: 30,
        time: 1,
        msg: "called with sk-live-secret-value",
        api_key: "sk-live",
        nested: { access_token: "tok-1", note: "bearer abcdefghijklmnop" },
      },
    ]);
    const result = queryLogFiles({ sources: [source(directory)] });
    const entry = result.entries[0];
    expect(entry?.fields.api_key).toBe("[redacted]");
    expect((entry?.fields.nested as { access_token: string }).access_token).toBe("[redacted]");
    expect(JSON.stringify(entry)).not.toContain("sk-live");
    expect(JSON.stringify(entry)).not.toContain("tok-1");
    expect(JSON.stringify(entry)).not.toContain("abcdefghijklmnop");
  });

  it("reads rotated files and stops at the byte budget", () => {
    const directory = tempDir();
    const older = JSON.stringify({ level: 30, time: 1, msg: "older" });
    const mid = JSON.stringify({ level: 30, time: 2, msg: "mid" });
    const newer = JSON.stringify({ level: 30, time: 3, msg: "newer" });
    fs.writeFileSync(path.join(directory, "control-plane.log.1"), `${older}\n`);
    fs.writeFileSync(path.join(directory, "control-plane.log"), `${mid}\n${newer}\n`);
    const now = Date.now();
    fs.utimesSync(path.join(directory, "control-plane.log"), now / 1000, now / 1000);
    fs.utimesSync(path.join(directory, "control-plane.log.1"), (now - 60_000) / 1000, (now - 60_000) / 1000);

    const all = queryLogFiles({ sources: [source(directory)], sort: "time", order: "asc" });
    expect(all.entries.map((entry) => entry.action)).toEqual(["older", "mid", "newer"]);
    expect(all.files).toEqual(["control-plane.log", "control-plane.log.1"]);

    const tail = queryLogFiles({
      sources: [source(directory)],
      maxBytes: Buffer.byteLength(`${newer}\n`) + 8,
      maxLines: 50,
    });
    expect(tail.truncated).toBe(true);
    expect(tail.entries.map((entry) => entry.action)).toEqual(["newer"]);
  });

  it("does not follow a symlink out of the log directory", () => {
    const directory = tempDir();
    const outside = tempDir();
    fs.writeFileSync(
      path.join(outside, "secret.log"),
      `${JSON.stringify({ msg: "hidden", token: "super-secret" })}\n`,
    );
    fs.symlinkSync(path.join(outside, "secret.log"), path.join(directory, "control-plane.log"));
    const result = queryLogFiles({ sources: [source(directory)] });
    expect(result.entries).toEqual([]);
    expect(result.files).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("super-secret");
  });

  it("ignores a file name that leaves the directory", () => {
    const directory = tempDir();
    const result = queryLogFiles({
      sources: [source(directory, "../control-plane.log")],
    });
    expect(result.entries).toEqual([]);
  });

  it("matches a user id supplied by an email lookup", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      { level: 30, time: 1, userId: "abc", msg: "one" },
      { level: 30, time: 2, userId: "xyz", msg: "two" },
    ]);
    const result = queryLogFiles({
      sources: [source(directory)],
      user: "ada@example.com",
      userIds: ["xyz"],
    });
    expect(result.entries.map((entry) => entry.action)).toEqual(["two"]);
  });
});

describe("logSourcesFromEnv", () => {
  it("defaults to the control-plane and execution-plane files", () => {
    const sources = logSourcesFromEnv({});
    expect(sources.map((item) => item.fileName)).toEqual(["control-plane.log", "execution-plane.log"]);
    expect(sources.every((item) => item.directory === "./logs")).toBe(true);
  });

  it("includes a shared file name when the execution plane has its own directory", () => {
    const sources = logSourcesFromEnv({
      LOG_DIR: "/var/log/wisestack",
      LOG_FILE_NAME: "web.log",
      EXEC_LOG_DIR: "/var/log/wisestack/exec",
    });
    expect(sources).toEqual([
      { label: "control-plane", directory: "/var/log/wisestack", fileName: "web.log" },
      { label: "execution-plane", directory: "/var/log/wisestack/exec", fileName: "execution-plane.log" },
      { label: "execution-plane", directory: "/var/log/wisestack/exec", fileName: "web.log" },
    ]);
  });

  it("reads both service files once when they share a directory", () => {
    const sources = logSourcesFromEnv({
      LOG_DIR: "/var/log/wisestack",
      LOG_FILE_NAME: "control-plane.log",
      LOG_SINK: "file",
      EXEC_LOG_SINK: "file",
    });
    expect(sources).toEqual([
      { label: "control-plane", directory: "/var/log/wisestack", fileName: "control-plane.log" },
      { label: "execution-plane", directory: "/var/log/wisestack", fileName: "execution-plane.log" },
    ]);
  });
});

describe("a shared log directory", () => {
  it("returns lines from both files", () => {
    const directory = tempDir();
    writeLines(directory, "control-plane.log", [
      { level: "info", time: "2026-11-06T12:00:00.000Z", service: "control-plane", event: "execution plane request" },
    ]);
    writeLines(directory, "execution-plane.log", [
      { level: "info", time: "2026-11-06T12:00:01.000Z", service: "execution-plane", event: "workflow_started" },
    ]);
    const result = queryLogFiles({
      sources: [
        { label: "control-plane", directory, fileName: "control-plane.log" },
        { label: "execution-plane", directory, fileName: "execution-plane.log" },
      ],
      sort: "time",
      order: "asc",
    });
    expect(result.entries.map((entry) => entry.service)).toEqual(["control-plane", "execution-plane"]);
    expect(result.files.sort()).toEqual(["control-plane.log", "execution-plane.log"]);
    expect(result.directories).toEqual([fs.realpathSync(directory)]);
  });
});

describe("logDirectoryNotice", () => {
  it("stays quiet when a file was read", () => {
    expect(logDirectoryNotice({ files: ["control-plane.log"], directories: ["/logs"] }, {})).toBeNull();
  });

  it("says file logging is off when neither sink writes files", () => {
    const notice = logDirectoryNotice({ files: [], directories: [] }, { LOG_SINK: "stdout" });
    expect(notice).toMatch(/File logging is off/);
  });

  it("says the directory is empty when file logging is on", () => {
    const notice = logDirectoryNotice(
      { files: [], directories: ["/logs"] },
      { LOG_SINK: "file", EXEC_LOG_SINK: "file" },
    );
    expect(notice).toMatch(/No log lines/);
  });
});
