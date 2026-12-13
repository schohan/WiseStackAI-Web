// Stack smoke test: one mock Quick Compare through the gateway, a web replica and a worker.
// Runs inside a web container (deploy/ops smoke local), which has the app's settings and packages:
//   1. sign in as the superadmin (bootstrap.env) through the gateway
//   2. give the superadmin's org one test model, credits and a project (written to MongoDB)
//   3. start a Quick Compare over HTTP, then wait for the worker to complete it
// Exit 0 on success. Only for stacks with INFERENCE_MODE=mock: it adds test data.
import { MongoClient, ObjectId } from "mongodb";

const BASE = process.env.SMOKE_BASE_URL ?? "http://gateway";
const ORIGIN = process.env.BETTER_AUTH_URL;
const TIMEOUT_MS = 90_000;
const fail = (message) => {
  console.error(`[smoke] FAIL ${message}`);
  process.exit(1);
};
const step = (message) => console.log(`[smoke] ${message}`);

if ((process.env.INFERENCE_MODE ?? "").toLowerCase() !== "mock") fail("INFERENCE_MODE must be mock; this test adds test data.");
const email = process.env.SUPERADMIN_EMAIL;
const password = process.env.SUPERADMIN_PASSWORD;
if (!email || !password) fail("SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD are needed.");

const cookies = new Map();
const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
async function api(method, path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      ...(cookies.size ? { cookie: cookieHeader() } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const line of setCookies) {
    const [pair] = line.split(";");
    const at = pair.indexOf("=");
    cookies.set(pair.slice(0, at), pair.slice(at + 1));
  }
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: response.status, json };
}

step(`sign in through ${BASE}`);
const signIn = await api("POST", "/api/auth/sign-in/email", { email, password });
if (signIn.status !== 200 || cookies.size === 0) fail(`sign-in returned ${signIn.status}: ${JSON.stringify(signIn.json)}`);

const client = new MongoClient(process.env.DATABASE_URL);
await client.connect();
const db = client.db();
try {
  const user = await db.collection("users").findOne({ email });
  if (!user) fail("superadmin user not found");
  // The superadmin's own organization, and a team in it (a superadmin sees every team).
  const membership = await db.collection("memberships").findOne({ userId: user._id, organizationId: { $ne: null } });
  if (!membership) fail("the superadmin has no organization");
  const orgId = membership.organizationId;
  const team = await db.collection("teams").findOneAndUpdate(
    { organizationId: orgId, slug: "smoke" },
    { $setOnInsert: { organizationId: orgId, name: "Smoke", slug: "smoke", createdBy: user._id, createdAt: new Date(), updatedAt: new Date() } },
    { upsert: true, returnDocument: "after" },
  );
  cookies.set("wisestack_active_team_id", team._id.toString());
  step(`org ${orgId}, team ${team._id}`);

  const now = new Date();
  await db.collection("systemConfig").updateOne(
    { key: "enableQuickCompare" },
    { $set: { value: { mode: "all", tenantIds: [] }, valueType: "json", scope: "global", updatedAt: now } },
    { upsert: true },
  );
  await db.collection("billingAccounts").updateOne({ organizationId: orgId }, { $max: { creditBalance: 1000 } });
  await db.collection("inferenceModels").updateOne(
    { id: "smoke/echo" },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        id: "smoke/echo",
        name: "Smoke Echo",
        providerSlug: "smoke",
        status: "active",
        capabilities: ["Chat", "Text-to-text"],
        context_length: 8000,
        pricing: { input1kTokens: 0.0001, output1kTokens: 0.0001, currency: "USD" },
        releasedAt: now,
      },
    },
    { upsert: true },
  );
  const project = await db.collection("projects").findOneAndUpdate(
    { organizationId: orgId, name: "Stack smoke test" },
    {
      $setOnInsert: {
        organizationId: orgId,
        teamId: team._id,
        name: "Stack smoke test",
        requirements: { taskType: "general" },
        visibility: "org",
        createdBy: user._id,
        createdAt: now,
      },
      $set: { updatedAt: now },
    },
    { upsert: true, returnDocument: "after" },
  );

  step("start a Quick Compare");
  const created = await api("POST", `/api/orgs/${orgId}/quick-compare`, {
    projectId: project._id.toString(),
    teamId: team._id.toString(),
    categoryId: "text-generation",
    prompt: "Say hello in five words.",
    inferenceIds: ["smoke/echo"],
  });
  if (created.status !== 200 && created.status !== 201 && created.status !== 202) {
    fail(`create returned ${created.status}: ${JSON.stringify(created.json)}`);
  }
  const matchId = created.json?.id ?? created.json?._id ?? created.json?.trial?.id ?? created.json?.trial?._id;
  if (!matchId) fail(`no match id in ${JSON.stringify(created.json).slice(0, 300)}`);

  const deadline = Date.now() + TIMEOUT_MS;
  let status = "";
  while (Date.now() < deadline) {
    const read = await api("GET", `/api/orgs/${orgId}/quick-compare/${matchId}`);
    status = read.json?.status ?? read.json?.trial?.status ?? `HTTP ${read.status}`;
    if (status === "completed") break;
    if (["failed", "cancelled"].includes(status)) fail(`Quick Compare ended ${status}: ${JSON.stringify(read.json).slice(0, 500)}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (status !== "completed") fail(`Quick Compare still ${status} after ${TIMEOUT_MS / 1000} s`);

  const job = await db.collection("jobQueue").findOne({ type: "quick_compare", "payload.trialId": String(matchId) });
  step(`Quick Compare ${matchId} completed by worker ${job?.leaseOwner ?? "(lease cleared)"} (job ${job?.status ?? "?"})`);
  step("PASS");
} finally {
  await client.close();
}
