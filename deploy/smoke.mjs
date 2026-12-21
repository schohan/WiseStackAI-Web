// Stack smoke test through the gateway, a web replica and a worker, on the stack's real database.
// Runs in a container of the app's image, with its settings and packages (deploy/ops smoke <env>):
//   1. sign in as the superadmin (bootstrap.env) through the gateway
//   2. give the superadmin's org one test model, credits and a project (written to MongoDB)
//   3. start a Quick Compare over HTTP, then wait for the worker to complete it
//   4. invite a new address, sign it up through the invite and accept it: sign-up writes in a
//      transaction, so this fails on a database that can't run them. The invitee is removed after.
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
const cookieHeader = (jar) => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
// `jar` is whose session the request runs in: the superadmin's by default.
async function api(method, path, body, { jar = cookies, headers = {} } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      ...(jar.size ? { cookie: cookieHeader(jar) } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const line of setCookies) {
    const [pair] = line.split(";");
    const at = pair.indexOf("=");
    jar.set(pair.slice(0, at), pair.slice(at + 1));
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

  const inviteeEmail = `smoke-${Date.now()}@smoke.test`;
  step(`invite ${inviteeEmail}, sign up through the invite, accept`);
  let inviteError;
  try {
    const invited = await api("POST", `/api/orgs/${orgId}/invites`, { email: inviteeEmail, role: "org_member" });
    if (invited.status !== 201) throw new Error(`invite returned ${invited.status}: ${JSON.stringify(invited.json)}`);
    // The token reaches people by email; read it from the database instead.
    const invite = await db.collection("invites").findOne({ email: inviteeEmail, acceptedAt: null });
    if (!invite?.token) throw new Error("the invite was not stored");

    const invitee = new Map();
    const signedUp = await api(
      "POST",
      "/api/auth/sign-up/email",
      { email: inviteeEmail, password: `Smoke-${new ObjectId()}`, name: "Smoke Invitee" },
      { jar: invitee, headers: { "x-invite-token": invite.token } },
    );
    if (signedUp.status !== 200 || invitee.size === 0) throw new Error(`sign-up returned ${signedUp.status}: ${JSON.stringify(signedUp.json)}`);

    const accepted = await api("POST", `/api/invites/${invite.token}`, undefined, { jar: invitee });
    if (accepted.status !== 200) throw new Error(`accept returned ${accepted.status}: ${JSON.stringify(accepted.json)}`);
    const userId = new ObjectId(String(signedUp.json?.user?.id));
    const member = await db.collection("memberships").findOne({ userId, organizationId: orgId, status: "active" });
    if (!member) throw new Error("the invitee has no active membership");
    step("invitee signed up and joined");
  } catch (error) {
    inviteError = error;
  } finally {
    // Leave no member behind: repeated runs would otherwise use up the org's seats.
    const user = await db.collection("users").findOne({ email: inviteeEmail });
    if (user) {
      for (const name of ["memberships", "sessions", "accounts"]) await db.collection(name).deleteMany({ userId: user._id });
      await db.collection("users").deleteOne({ _id: user._id });
    }
    await db.collection("invites").deleteMany({ email: inviteeEmail });
  }
  if (inviteError) fail(inviteError.message);
  step("PASS");
} finally {
  await client.close();
}
