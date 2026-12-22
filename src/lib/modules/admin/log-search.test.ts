import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { readRequest, searchLines, searchRequests, type LogSearch } from "./log-search";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "wisestack-log-search-"));
const file = path.join(directory, "wisestack.log");
const T = Date.parse("2026-12-22T10:00:00Z");
const MINUTE = 60_000;
const ACME = "6b22e5aec31c70fd449e8f5c";
const OTHER = "6b22e5aec31c70fd449e8f5d";

const request = (minute: number, requestId: string, fields: object) => ({
  level: 30, time: T + minute * MINUTE, requestId, status: 200, durationMs: 10, msg: "request", ...fields,
});

const lines = [
  { level: 30, time: T, role: "worker", msg: "process starting" },
  request(1, "sign-in", { userId: "ada", method: "POST", path: "/api/auth/sign-in/email" }),
  request(2, "invite", { orgId: ACME, userId: "ada", method: "POST", path: `/api/orgs/${ACME}/invites`, status: 201 }),
  request(3, "refused", { level: 40, orgId: ACME, userId: "bob", method: "POST", path: `/api/orgs/${ACME}/invites`, status: 403, error: "Not allowed" }),
  { level: 30, time: T + 4 * MINUTE - 5, requestId: "compare", orgId: ACME, userId: "ada", jobId: "job-1", jobType: "quick_compare", msg: "job queued" },
  request(4, "compare", { orgId: ACME, userId: "ada", method: "POST", path: `/api/orgs/${ACME}/quick-compare`, status: 202, durationMs: 900 }),
  { level: 50, time: T + 30 * MINUTE, role: "worker", requestId: "compare", jobId: "job-1", jobType: "quick_compare", err: { message: "provider said no\nstack" }, msg: "job failed" },
  request(6, "elsewhere", { orgId: OTHER, userId: "ada", method: "GET", path: `/api/orgs/${OTHER}/projects` }),
  request(7, "webhook", { orgId: ACME, method: "POST", path: "/api/webhooks/stripe" }),
];
fs.writeFileSync(file, `${lines.map((line) => JSON.stringify(line)).join("\n")}\nnot json\n`);
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

const search = (filters: Partial<LogSearch> = {}) => searchRequests({ files: [file], limit: 50, offset: 0, ...filters });
const ids = async (filters: Partial<LogSearch>) => (await search(filters)).requests.map(({ id }) => id);

describe("searchRequests", () => {
  it("answers one row per request, newest first, a job's failure on the request that started it", async () => {
    const { requests, total, warning, error } = await search();
    expect(requests.map(({ id }) => id)).toEqual(["webhook", "elsewhere", "compare", "refused", "invite", "sign-in"]);
    expect({ total, warning, error }).toEqual({ total: 6, warning: 1, error: 1 });
    expect(requests[2]).toMatchObject({
      name: "Run comparison", type: "comparisons", status: 202, durationMs: 900, outcome: "error",
      problem: "provider said no", jobs: 1, lines: 3, orgId: ACME, userId: "ada",
    });
    expect(requests[3]).toMatchObject({ outcome: "warning", problem: "Not allowed" });
  });

  it("finds a customer's requests, with its members' sign-ins but not their work elsewhere", async () => {
    expect(await ids({ orgIds: [ACME], memberIds: ["ada", "bob"] })).toEqual(["webhook", "compare", "refused", "invite", "sign-in"]);
    expect(await ids({ orgIds: [] })).toEqual([]);
  });

  it("filters by user, type, result, text and changes", async () => {
    expect(await ids({ userIds: ["bob"] })).toEqual(["refused"]);
    expect(await ids({ type: "payments" })).toEqual(["webhook"]);
    expect(await ids({ outcome: "problems" })).toEqual(["compare", "refused"]);
    expect(await ids({ outcome: "error" })).toEqual(["compare"]);
    expect(await ids({ q: "Provider Said" })).toEqual(["compare"]);
    expect(await ids({ changesOnly: true })).not.toContain("elsewhere");
  });

  it("counts every type under the other filters, whichever type is chosen", async () => {
    const { types, total } = await search({ orgIds: [ACME], type: "invites" });
    expect(total).toBe(2);
    expect(types).toEqual({ invites: 2, comparisons: 1, payments: 1 });
  });

  it("goes by when the request started, and still sees its job fail later", async () => {
    const { requests } = await search({ from: T + 4 * MINUTE - 10, to: T + 5 * MINUTE });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ id: "compare", outcome: "error" });
  });

  it("finds a request or job id at any time", async () => {
    const late = { from: T + 600 * MINUTE };
    expect(await ids({ ...late, requestId: "invite" })).toEqual(["invite"]);
    expect(await ids({ ...late, requestId: "job-1" })).toEqual(["compare"]);
    expect(await ids({ requestId: "nothing" })).toEqual([]);
  });

  it("sorts by duration and pages", async () => {
    expect((await ids({ sort: "duration", order: "desc" }))[0]).toBe("compare");
    expect(await ids({ limit: 2, offset: 2 })).toEqual(["compare", "refused"]);
    expect((await ids({ order: "asc" }))[0]).toBe("sign-in");
  });

  it("counts over time in buckets that add up to the total", async () => {
    const { buckets, bucketMs, total } = await search({ from: T, to: T + 60 * MINUTE });
    expect(bucketMs).toBe(2 * MINUTE);
    expect(buckets[0]!.start).toBe(T);
    expect(buckets.reduce((sum, { ok, warning, error }) => sum + ok + warning + error, 0)).toBe(total);
    expect(buckets[2]).toEqual({ start: T + 4 * MINUTE, ok: 0, warning: 0, error: 0 });
  });
});

describe("searchLines", () => {
  const find = async (filters: Partial<LogSearch>) =>
    (await searchLines({ files: [file], limit: 50, offset: 0, ...filters })).entries.map(({ message }) => message);

  it("lists the processes' own lines too, until a customer is chosen", async () => {
    expect(await find({ order: "asc" })).toContain("process starting");
    expect(await find({ orgIds: [ACME] })).not.toContain("process starting");
  });

  it("knows a job line's customer from the request that started it", async () => {
    expect(await find({ orgIds: [ACME], outcome: "error" })).toEqual(["job failed"]);
  });
});

describe("readRequest", () => {
  it("tells one request from start to finish, from its own id or its job's", async () => {
    const byRequest = await readRequest([file], "compare");
    expect(byRequest?.entries.map(({ message }) => message)).toEqual(["job queued", "request", "job failed"]);
    expect(byRequest).toMatchObject({ jobIds: ["job-1"], total: 3, request: { id: "compare", outcome: "error" } });
    expect(await readRequest([file], "job-1")).toEqual(byRequest);
    expect(await readRequest([file], "nothing")).toBeNull();
  });
});
