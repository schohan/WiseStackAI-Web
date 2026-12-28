import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { migration042JobQueue } from "../../../lib/db/migrations/042-job-queue.js";
import { migration050BenchmarkSchedules } from "../../../lib/db/migrations/050-benchmark-schedules.js";
import { seed016RbacSync } from "../../../lib/db/seeds/016-rbac-sync.js";
import { ROLE_DEFINITIONS } from "../../../lib/modules/rbac/rbac.schema.js";
import { getRunLimit } from "../../../lib/modules/run-limits/run-limits.js";
import { queueDuePromptChecks, runDuePromptChecks } from "../../../lib/features/drift/workflows/prompt-check/prompt-check-scheduler.js";
import { PromptWatchService } from "../../../lib/features/drift/workflows/prompt-check/prompt-watch.service.js";
import { runDueBenchmarks, startDueBenchmarks } from "../../../lib/features/benchmarks/workflows/runs/benchmark-scheduler.js";
import { STAGED_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";
import { GOLDEN_DATASET_VERSIONS_COLLECTION } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import type { RunFrequency } from "../../../lib/run-frequency.js";

let db: Db;
let viewer: ObjectId;

vi.mock("../../../lib/db-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/db-config")>()),
  getMongoDb: () => db,
}));
// Who is signed in is faked; what their role may do is read from the seeded roles.
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: async () => ({ user: { id: viewer.toString() } }),
  resolveTenantContext: async () => orgId,
}));

const orgId = new ObjectId();
const projectId = new ObjectId();
const teamId = new ObjectId();
const users = {
  superadmin: new ObjectId(),
  org_admin: new ObjectId(),
  org_member: new ObjectId(),
  viewer: new ObjectId(),
};
type Role = keyof typeof users;

const platformApi = await import("../../../pages/api/admin/run-limits");
const orgApi = await import("../../../pages/api/orgs/[orgId]/run-limits");
const watchApi = await import("../../../pages/api/orgs/[orgId]/quick-compare/[matchId]/watch/index");
const benchmarkApi = await import("../../../pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/schedule");

async function call(
  handler: (context: APIContext) => Response | Promise<Response>,
  role: Role,
  body?: unknown,
  params: Record<string, string> = {},
) {
  viewer = users[role];
  const res = await handler({
    params: { orgId: orgId.toString(), ...params },
    url: new URL("http://localhost/api"),
    request: new Request("http://localhost/api", body === undefined ? {} : { method: "PUT", body: JSON.stringify(body) }),
  } as unknown as APIContext);
  return { status: res.status, body: await res.json() };
}

const setPlatform = (comparisonWatch: string, benchmark: string, role: Role = "superadmin") =>
  call(platformApi.PUT, role, { comparisonWatch, benchmark });
const setOrg = (comparisonWatch: string | null, benchmark: string | null, role: Role = "org_admin") =>
  call(orgApi.PUT, role, { comparisonWatch, benchmark });
const setWatch = (matchId: ObjectId, frequency: string | null, role: Role = "org_member") =>
  call(watchApi.PUT, role, { enabled: true, frequency }, { matchId: matchId.toString() });
const setBenchmark = (id: ObjectId, frequency: string | null, role: Role = "org_member") =>
  call(benchmarkApi.PUT, role, { frequency }, { benchmarkId: id.toString() });

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const start = new Date("2026-12-01T00:00:00Z");
const after = (ms: number) => new Date(start.getTime() + ms);

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  await migration042JobQueue.up(db);
  await migration050BenchmarkSchedules.up(db);
  const now = new Date();
  const roles = ROLE_DEFINITIONS.map((role) => ({ _id: new ObjectId(), name: role.name as string }));
  await db.collection("roles").insertMany(roles);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await seed016RbacSync.run(db);
  log.mockRestore();
  await db.collection("memberships").insertMany(
    (Object.keys(users) as Role[]).map((role) => ({
      userId: users[role],
      organizationId: orgId,
      teamId,
      roleId: roles.find((row) => row.name === role)!._id,
      status: "active",
    })),
  );
  await db.collection("organizations").insertOne({
    _id: orgId, name: "Org", slug: "org", ownerId: users.org_admin, plan: "enterprise", featureFlags: {}, status: "active", createdAt: now, updatedAt: now,
  });
  await db.collection("projects").insertOne({
    _id: projectId, organizationId: orgId, teamId: null, name: "P", visibility: "org", status: "active", createdBy: users.org_admin, ownerId: users.org_admin, createdAt: now, updatedAt: now,
  });
  await db.collection("billingAccounts").insertOne({
    organizationId: orgId, plan: "enterprise", creditBalance: 100, status: "active",
    limits: { maxBenchmarksPerMonth: -1 }, usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
    createdAt: now, updatedAt: now,
  });
  await db.collection("systemConfig").insertMany([
    { key: "enableDriftMonitoring", value: true, valueType: "boolean", scope: "org", scopeId: orgId.toString() },
    { key: "platformModels.driftSimilarity", value: "acme/embed", valueType: "string", scope: "global" },
  ]);
});

async function comparison() {
  const _id = new ObjectId();
  await db.collection("quickCompares").insertOne({
    _id, organizationId: orgId, projectId, teamId: null, categoryId: "text-generation", prompt: "Hello",
    models: [{ inferenceId: "acme/alpha", displayName: "Alpha", providerSlug: "acme" }],
    outputs: [{ inferenceId: "acme/alpha", text: "Hi" }],
    status: "completed", currentRunId: "run-1", winnerInferenceId: "acme/alpha", choice: { name: "Greeting", chosenAt: new Date() },
    progress: { completed: 1, total: 1 }, createdBy: users.org_member, createdAt: new Date(), updatedAt: new Date(),
  });
  return _id;
}

/** A finished definition with 2 cases and 1 model: 2 credits a run. */
async function benchmark(overrides: Record<string, unknown> = {}) {
  const [_id, datasetId, versionId, modelId] = [new ObjectId(), new ObjectId(), new ObjectId(), new ObjectId()];
  const now = new Date();
  const common = { organizationId: orgId, createdBy: users.org_member, createdAt: now, updatedAt: now };
  await db.collection("goldenDatasets").insertOne({
    _id: datasetId, teamId, projectId, name: "D", currentVersion: 1, format: "json", status: "active",
    versions: [{ version: 1, versionId, sampleCount: 2, storageSizeMb: 0, status: "ready", createdBy: users.org_member, createdAt: now }],
    ...common,
  });
  await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
    _id: versionId, datasetId, version: 1, metadata: { sampleCount: 2, avgInputLength: 1, avgOutputLength: 1 }, storageSizeMb: 0, status: "ready",
    samples: [0, 1].map((i) => ({ id: `c${i}`, kind: "text_generation", input: `in ${i}`, expected: { type: "equals", value: "out" }, environment: {}, metadata: {}, tags: [] })),
    ...common,
  });
  await db.collection(STAGED_MODELS_COLLECTION).insertOne({
    _id: modelId, providerId: new ObjectId(), identifier: `m-${modelId}`, displayName: "M", capabilities: [], contextWindow: 4096,
    pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" }, leaderboardScores: {}, deploymentOptions: [],
    compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] }, status: "active", dataQuality: "complete", ...common,
  });
  const config = { metrics: ["accuracy"], runsPerSample: 1 };
  await db.collection("benchmarks").insertOne({
    _id, kind: "definition", teamId, projectId, name: "B", status: "active", datasetId, datasetVersion: 1,
    modelIds: [modelId], shortlistedModelIds: [modelId.toString()], config, defaultConfig: config, ...common, ...overrides,
  });
  return _id;
}

const scheduled = (frequency: RunFrequency, lastRunAt?: Date) => ({
  schedule: { frequency, setBy: users.org_member, since: start, ...(lastRunAt ? { lastRunAt } : {}) },
});
const readBenchmark = (id: ObjectId) => db.collection("benchmarks").findOne({ _id: id });
const runsOf = (id: ObjectId) => db.collection("benchmarks").countDocuments({ definitionId: id });
const balance = async () => (await db.collection("billingAccounts").findOne({ organizationId: orgId }))?.creditBalance;

/** A watch whose last scheduled check was at `start` and has finished. */
async function checkedWatch(frequency: RunFrequency | null) {
  const matchId = await comparison();
  await new PromptWatchService(db, orgId).enable(matchId, {}, { actorId: users.org_member, headers: new Headers() });
  await db.collection("driftPromptWatches").updateOne(
    { quickCompareId: matchId },
    { $set: { frequency, lastScheduledAt: start } },
  );
  return matchId;
}

describe("setting limits", () => {
  it("starts from the platform defaults", async () => {
    expect((await call(platformApi.GET, "superadmin")).body.limits).toEqual({ comparisonWatch: "daily", benchmark: "weekly" });
    expect(await getRunLimit(db, orgId, "benchmark")).toEqual({ fastest: "weekly", setBy: "platform" });
  });

  it("ignores a stored value it can't read", async () => {
    await db.collection("systemConfig").insertOne({ key: "runLimits", scope: "global", valueType: "json", value: { comparisonWatch: "secondly" } });
    expect((await getRunLimit(db, orgId, "comparisonWatch")).fastest).toBe("daily");
  });

  it("lets only a superadmin set the platform's, and only an org admin the organization's", async () => {
    for (const role of ["org_admin", "org_member", "viewer"] as const) {
      expect((await setPlatform("hourly", "daily", role)).status).toBe(403);
    }
    for (const role of ["org_member", "viewer"] as const) {
      expect((await setOrg("weekly", null, role)).status).toBe(403);
    }
    expect((await setPlatform("hourly", "daily")).status).toBe(200);
    expect((await setOrg("weekly", null)).body).toEqual({
      limits: { comparisonWatch: "weekly", benchmark: null },
      platform: { comparisonWatch: "hourly", benchmark: "daily" },
    });
  });

  it("refuses an organization limit looser than the platform's", async () => {
    const res = await setOrg("hourly", null);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: "The fastest the platform allows for comparison watches is every day. Choose that or slower.",
      code: "FASTER_THAN_LIMIT",
    });
    expect((await call(orgApi.GET, "org_admin")).body.limits).toEqual({ comparisonWatch: null, benchmark: null });
  });

  it("applies the platform's when it overtakes the organization's", async () => {
    await setPlatform("hourly", "daily");
    await setOrg("four_hourly", "daily");
    expect(await getRunLimit(db, orgId, "comparisonWatch")).toEqual({ fastest: "four_hourly", setBy: "organization" });
    await setPlatform("weekly", "daily");
    expect(await getRunLimit(db, orgId, "comparisonWatch")).toEqual({ fastest: "weekly", setBy: "platform" });
  });

  it("refuses values that aren't frequencies, and saves nothing", async () => {
    expect((await setPlatform("often", "daily")).status).toBe(400);
    expect((await setOrg("weekly", "often")).status).toBe(400);
    expect((await call(orgApi.PUT, "org_admin", { comparisonWatch: "weekly" })).status).toBe(400);
    expect((await call(orgApi.GET, "org_admin")).body.limits).toEqual({ comparisonWatch: null, benchmark: null });
  });

  it("records each change in the audit log", async () => {
    await setPlatform("hourly", "daily");
    await setOrg("weekly", null);
    const actions = await db.collection("auditLogs").find().toArray();
    expect(actions.map((row) => row.action)).toEqual(["system.config_update", "org.run_limits_update"]);
    expect(actions[1]).toMatchObject({ before: { comparisonWatch: null, benchmark: null }, after: { comparisonWatch: "weekly", benchmark: null } });
  });
});

describe("a member's choice", () => {
  it("is refused for a watch when faster than the organization's limit, and names who set it", async () => {
    await setPlatform("half_hourly", "daily");
    await setOrg("hourly", null);
    const matchId = await comparison();
    const res = await setWatch(matchId, "half_hourly");
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: "The fastest your organization allows is every hour. Choose that or slower.",
      code: "FASTER_THAN_LIMIT",
    });
    expect(await db.collection("driftPromptWatches").countDocuments({})).toBe(0);
    expect((await setWatch(matchId, "hourly")).status).toBe(200);
  });

  it("is refused for a benchmark when faster than the platform's limit", async () => {
    const id = await benchmark();
    const res = await setBenchmark(id, "daily");
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("the platform allows is every week");
    expect((await readBenchmark(id))?.schedule).toBeUndefined();

    const saved = await setBenchmark(id, "weekly");
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ schedule: { frequency: "weekly", problem: null }, creditsPerRun: 2 });
    expect(await db.collection("auditLogs").findOne({ action: "benchmark.schedule" })).toMatchObject({ after: { frequency: "weekly" } });
    expect((await setBenchmark(id, null)).body.schedule).toBeNull();
  });

  it("can't be made by a viewer", async () => {
    expect((await setWatch(await comparison(), "daily", "viewer")).status).toBe(403);
    expect((await setBenchmark(await benchmark(), "weekly", "viewer")).status).toBe(403);
  });

  it("needs a benchmark that is ready to run", async () => {
    for (const status of ["draft", "archived"]) {
      expect((await setBenchmark(await benchmark({ status }), "weekly")).status).toBe(409);
    }
  });
});

describe("due answer checks", () => {
  const queued = async (now: Date) => (await queueDuePromptChecks(db, orgId, now)).queued;

  it("run once the interval has passed, not before", async () => {
    await checkedWatch("daily");
    expect(await queued(after(DAY - 1000))).toBe(0);
    expect(await queued(after(DAY))).toBe(1);
  });

  it("run every 15 minutes once the platform allows it and the organization sets nothing slower", async () => {
    const matchId = await comparison();
    expect((await setWatch(matchId, "quarter_hourly")).status).toBe(400);
    await setPlatform("quarter_hourly", "quarter_hourly");
    expect((await setWatch(matchId, "quarter_hourly")).status).toBe(200);
    expect((await setBenchmark(await benchmark(), "quarter_hourly")).status).toBe(200);
    await db.collection("driftPromptWatches").updateOne({ quickCompareId: matchId }, { $set: { lastScheduledAt: start } });
    expect(await queued(after(HOUR / 4 - 1000))).toBe(0);
    expect(await queued(after(HOUR / 4))).toBe(1);
  });

  it("follow the organization's schedule without a frequency of their own", async () => {
    await checkedWatch(null);
    await db.collection("driftConfigs").updateOne({ organizationId: orgId }, { $set: { schedule: "weekly" } });
    expect(await queued(after(2 * DAY))).toBe(0);
    expect(await queued(after(7 * DAY))).toBe(1);
  });

  it("slow down when a limit is tightened after saving, and speed up again when it is loosened", async () => {
    await setPlatform("hourly", "weekly");
    const matchId = await checkedWatch("hourly");
    await setOrg("daily", null);
    expect(await queued(after(2 * HOUR))).toBe(0);
    // The saved choice stays, so loosening the limit brings it back.
    expect((await db.collection("driftPromptWatches").findOne({ quickCompareId: matchId }))?.frequency).toBe("hourly");
    await setOrg(null, null);
    expect(await queued(after(2 * HOUR))).toBe(1);
  });

  it("aren't brought forward by turning the watch off and on", async () => {
    const matchId = await checkedWatch("daily");
    const service = new PromptWatchService(db, orgId);
    const ctx = { actorId: users.org_member, headers: new Headers() };
    await service.disable(matchId, ctx);
    await service.enable(matchId, {}, ctx);
    expect(await queued(after(HOUR))).toBe(0);
  });

  it("are charged once when two passes overlap", async () => {
    await checkedWatch("daily");
    const results = await Promise.all([1, 2, 3].map(() => queueDuePromptChecks(db, orgId, after(DAY))));
    expect(results.reduce((sum, row) => sum + row.queued, 0)).toBe(1);
    expect(await balance()).toBe(99);
  });

  it("stop for a suspended organization and while the schedule is paused", async () => {
    await checkedWatch("daily");
    await db.collection("driftConfigs").updateOne({ organizationId: orgId }, { $set: { enabled: false } });
    expect((await runDuePromptChecks(db, after(DAY))).queued).toBe(0);
    await db.collection("driftConfigs").updateOne({ organizationId: orgId }, { $set: { enabled: true } });
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { status: "suspended" } });
    expect((await runDuePromptChecks(db, after(DAY))).queued).toBe(0);
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { status: "active" } });
    expect((await runDuePromptChecks(db, after(DAY))).queued).toBe(1);
  });
});

describe("due benchmarks", () => {
  it("start one interval after scheduling, then one interval after each run", async () => {
    const id = await benchmark(scheduled("weekly"));
    expect(await startDueBenchmarks(db, orgId, after(7 * DAY - 1000))).toEqual({ started: 0, failed: 0 });
    expect(await startDueBenchmarks(db, orgId, after(7 * DAY))).toEqual({ started: 1, failed: 0 });
    const run = await db.collection("benchmarks").findOne({ definitionId: id });
    expect(run).toMatchObject({ runTrigger: "scheduled", status: "queued", createdBy: users.org_member });
    expect(run).not.toHaveProperty("schedule");
    expect(await balance()).toBe(98);

    await db.collection("benchmarks").updateOne({ _id: run!._id }, { $set: { status: "completed" } });
    expect((await startDueBenchmarks(db, orgId, after(13 * DAY))).started).toBe(0);
    expect((await startDueBenchmarks(db, orgId, after(14 * DAY))).started).toBe(1);
  });

  it("slow down to a limit tightened after saving", async () => {
    await setPlatform("daily", "daily");
    const id = await benchmark(scheduled("daily", start));
    await setOrg(null, "weekly");
    expect((await startDueBenchmarks(db, orgId, after(2 * DAY))).started).toBe(0);
    expect((await call(benchmarkApi.GET, "org_member", undefined, { benchmarkId: id.toString() })).body).toMatchObject({
      schedule: { frequency: "daily", nextRunAt: after(7 * DAY).toISOString() },
      limit: { fastest: "weekly", setBy: "organization" },
    });
    await setOrg(null, null);
    expect((await startDueBenchmarks(db, orgId, after(2 * DAY))).started).toBe(1);
  });

  it("start and charge once when two passes overlap", async () => {
    const id = await benchmark(scheduled("weekly"));
    await Promise.all([1, 2, 3].map(() => startDueBenchmarks(db, orgId, after(7 * DAY))));
    expect(await runsOf(id)).toBe(1);
    expect(await balance()).toBe(98);
  });

  it("wait for a run in progress", async () => {
    const id = await benchmark(scheduled("weekly"));
    await db.collection("benchmarks").insertOne({ kind: "run", definitionId: id, organizationId: orgId, status: "running" });
    expect((await startDueBenchmarks(db, orgId, after(7 * DAY))).started).toBe(0);
    expect((await readBenchmark(id))?.schedule.lastRunAt).toBeUndefined();
  });

  it("charge nothing without enough credits, say why, and try again an interval later", async () => {
    const id = await benchmark(scheduled("weekly"));
    await db.collection("billingAccounts").updateOne({ organizationId: orgId }, { $set: { creditBalance: 1 } });
    expect(await startDueBenchmarks(db, orgId, after(7 * DAY))).toEqual({ started: 0, failed: 1 });
    expect(await balance()).toBe(1);
    expect((await readBenchmark(id))?.schedule.problem).toBe("Not enough credits: a run needs 2 and there were 1.");
    expect(await startDueBenchmarks(db, orgId, after(8 * DAY))).toEqual({ started: 0, failed: 0 });

    await db.collection("billingAccounts").updateOne({ organizationId: orgId }, { $set: { creditBalance: 10 } });
    expect((await startDueBenchmarks(db, orgId, after(14 * DAY))).started).toBe(1);
    expect((await readBenchmark(id))?.schedule.problem).toBeUndefined();
  });

  it("stop at the monthly credit limit of the person who set them, and go on after a raise", async () => {
    const id = await benchmark(scheduled("weekly"));
    const limits = db.collection("creditLimits");
    await limits.insertOne({ organizationId: orgId, scope: "user", targetId: users.org_member, monthlyCredits: 1 });
    expect(await startDueBenchmarks(db, orgId, after(7 * DAY))).toEqual({ started: 0, failed: 1 });
    expect(await balance()).toBe(100);
    expect((await readBenchmark(id))?.schedule.problem).toBe(
      "Monthly credit limit reached: a run needs 2 and the person who set this schedule has 1 of 1 left. The next scheduled run tries again.",
    );
    await limits.updateOne({ organizationId: orgId }, { $set: { monthlyCredits: 2 } });
    expect((await startDueBenchmarks(db, orgId, after(14 * DAY))).started).toBe(1);
    expect((await readBenchmark(id))?.schedule.problem).toBeUndefined();
  });

  it("skip archived benchmarks, archived projects and suspended organizations", async () => {
    await benchmark({ ...scheduled("weekly"), status: "archived" });
    const now = after(7 * DAY);
    expect((await runDueBenchmarks(db, now)).started).toBe(0);
    await benchmark(scheduled("weekly"));
    await db.collection("projects").updateOne({ _id: projectId }, { $set: { status: "archived" } });
    expect((await runDueBenchmarks(db, now)).started).toBe(0);
    await db.collection("projects").updateOne({ _id: projectId }, { $set: { status: "active" } });
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { status: "suspended" } });
    expect((await runDueBenchmarks(db, now)).started).toBe(0);
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { status: "active" } });
    expect((await runDueBenchmarks(db, now)).started).toBe(1);
  });
});
