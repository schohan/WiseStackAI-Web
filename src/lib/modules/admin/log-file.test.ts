import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { logDirectoryNotice, logFilesOldestFirst, logSourceFromEnv, readLogLines, requestLines, toLogEntry, type LogRead } from "./log-file";

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wisestack-log-view-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

function write(directory: string, fileName: string, lines: unknown[]): void {
  fs.writeFileSync(path.join(directory, fileName), lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
}

const filesIn = (directory: string) => logFilesOldestFirst({ LOG_DIR: directory }).files;

async function messages(read: LogRead): Promise<{ messages: string[]; truncated: boolean }> {
  const found: string[] = [];
  const { truncated } = await readLogLines(read, (raw) => found.push(toLogEntry(raw).message));
  return { messages: found, truncated };
}

describe("readLogLines", () => {
  it("reads rotated files from the oldest line to the newest", async () => {
    const directory = tempDir();
    write(directory, "wisestack.log.10", [{ time: 1, msg: "oldest" }]);
    write(directory, "wisestack.log.2", [{ time: 2, msg: "older" }]);
    write(directory, "wisestack.log", [{ time: 3, msg: "mid" }, { time: 4, msg: "newer" }]);
    write(directory, "other.log", [{ time: 5, msg: "not ours" }]);
    expect(await messages({ files: filesIn(directory) })).toEqual({
      messages: ["oldest", "older", "mid", "newer"],
      truncated: false,
    });
  });

  it("keeps the newest part when there is more than it may read, without half a line", async () => {
    const directory = tempDir();
    const newer = { time: 3, msg: "newer" };
    write(directory, "wisestack.log.1", [{ time: 1, msg: "older" }]);
    write(directory, "wisestack.log", [{ time: 2, msg: "mid" }, newer]);
    const maxBytes = JSON.stringify(newer).length + 8;
    expect(await messages({ files: filesIn(directory), maxBytes })).toEqual({ messages: ["newer"], truncated: true });
  });

  it("skips lines and whole files from before the time asked for", async () => {
    const directory = tempDir();
    const now = Date.now();
    write(directory, "wisestack.log.1", [{ msg: "no time, in an old file" }]);
    fs.utimesSync(path.join(directory, "wisestack.log.1"), new Date(now - 7_200_000), new Date(now - 7_200_000));
    write(directory, "wisestack.log", [{ time: now - 7_200_000, msg: "early" }, { time: now, msg: "late" }]);
    expect((await messages({ files: filesIn(directory), from: now - 3_600_000 })).messages).toEqual(["late"]);
  });

  it("carries on when a file was rotated away", async () => {
    const directory = tempDir();
    write(directory, "wisestack.log", [{ time: 1, msg: "here" }]);
    const files = [path.join(directory, "wisestack.log.1"), ...filesIn(directory)];
    expect((await messages({ files })).messages).toEqual(["here"]);
  });
});

describe("logFilesOldestFirst", () => {
  it("does not follow a symlink out of the log directory", () => {
    const directory = tempDir();
    const outside = tempDir();
    write(outside, "secret.log", [{ msg: "hidden" }]);
    fs.symlinkSync(path.join(outside, "secret.log"), path.join(directory, "wisestack.log"));
    expect(filesIn(directory)).toEqual([]);
  });

  it("uses LOG_DIR and LOG_FILE_NAME, else ./logs/wisestack.log", () => {
    expect(logSourceFromEnv({})).toEqual({ directory: "./logs", fileName: "wisestack.log" });
    expect(logSourceFromEnv({ LOG_DIR: "/var/log/wisestack", LOG_FILE_NAME: "web.log" })).toEqual({
      directory: "/var/log/wisestack",
      fileName: "web.log",
    });
  });
});

describe("requestLines", () => {
  const LINES = [
    { time: 1, requestId: "r1", jobId: "j1", jobType: "demo", msg: "job queued" },
    { time: 2, requestId: "r1", msg: "request" },
    { time: 3, jobId: "j1", jobType: "demo", msg: "a job line that names no request" },
    { time: 4, requestId: "r2", jobId: "j1", msg: "someone else looking at the job" },
    { time: 5, requestId: "r3", msg: "about r1 but not of it" },
    { time: 6, requestId: "r1", jobId: "j1", jobType: "demo", msg: "job completed" },
  ];
  const OWN = ["job queued", "request", "a job line that names no request", "job completed"];

  it("gathers a request with its job's lines", async () => {
    const directory = tempDir();
    write(directory, "wisestack.log", LINES);
    const lines = await requestLines({ files: filesIn(directory) }, "r1");
    expect(lines.map((raw) => toLogEntry(raw).message)).toEqual(OWN);
  });

  it("finds the same lines from the job, without another request that mentions it", async () => {
    const directory = tempDir();
    write(directory, "wisestack.log", LINES);
    const read = { files: filesIn(directory) };
    expect(await requestLines(read, "j1")).toEqual(await requestLines(read, "r1"));
    expect((await requestLines(read, "r2")).map((raw) => toLogEntry(raw).message)).toEqual(["someone else looking at the job"]);
  });

  it("answers nothing for an id no line carries", async () => {
    const directory = tempDir();
    write(directory, "wisestack.log", LINES);
    expect(await requestLines({ files: filesIn(directory) }, "r9")).toEqual([]);
  });
});

describe("toLogEntry", () => {
  it("reads who and what a line is about", () => {
    const entry = toLogEntry(JSON.stringify({ level: 50, time: 1_797_912_295_929, role: "worker", requestId: "r", jobId: "j", orgId: "o", userId: "u", msg: "job failed" }));
    expect(entry).toMatchObject({ level: "error", time: 1_797_912_295_929, role: "worker", requestId: "r", jobId: "j", orgId: "o", userId: "u", message: "job failed" });
  });

  it("reads the older line formats", () => {
    const entry = toLogEntry(JSON.stringify({ level: "warning", timestamp: "2026-11-06T13:00:00.000Z", service: "worker", params: { org_id: "o" }, job_id: "j", event: "workflow_finished" }));
    expect(entry).toMatchObject({ level: "warn", time: Date.parse("2026-11-06T13:00:00Z"), role: "worker", orgId: "o", jobId: "j", message: "workflow_finished" });
  });

  it("doesn't take a run's id for a job's", () => {
    const entry = toLogEntry(JSON.stringify({ level: 30, time: 1, requestId: "r", runId: "run-1", msg: "run benchmark started" }));
    expect(entry).toMatchObject({ jobId: null, fields: { runId: "run-1" } });
  });

  it("removes secrets", () => {
    const text = JSON.stringify(
      toLogEntry(
        JSON.stringify({ msg: "called with sk-live-secret-value", api_key: "sk-live", nested: { access_token: "tok-1", note: "bearer abcdefghijklmnop" } }),
      ),
    );
    for (const secret of ["sk-live", "tok-1", "abcdefghijklmnop"]) expect(text).not.toContain(secret);
  });
});

describe("logDirectoryNotice", () => {
  it("stays quiet when there are files", () => {
    expect(logDirectoryNotice(["wisestack.log"], {})).toBeNull();
  });

  it("says why there are none", () => {
    const directory = tempDir();
    expect(logDirectoryNotice([], { MONITORING: "1" })).toMatch(/Log files are off/);
    expect(logDirectoryNotice([], { LOG_DIR: path.join(directory, "missing") })).toMatch(/not there yet/);
    expect(logDirectoryNotice([], { LOG_DIR: directory })).toMatch(/No log lines/);
  });
});
