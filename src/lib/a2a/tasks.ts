import { ObjectId, type Db } from "mongodb";
import { getMongoDb } from "../db-config";
import { isApiKeyAuth, requireAuth, type ApiKeyAuthSession } from "../middleware/auth";
import { assertApiAccessEnabled } from "../middleware/api-key-access";
import { requireMachineAccess } from "../middleware/rbac";
import type { PermissionKey } from "../modules/rbac/rbac.schema";
import { executeTool, type ToolActor, type ToolServices } from "../mcp/execute-tool";

const TASKS = "a2aTasks";

const SKILL_PERMISSION: Record<string, PermissionKey> = {
  "find-cheap-models": "quickCompare.read",
  "run-quick-compare": "quickCompare.run",
  "run-benchmark": "benchmark.run",
  billing: "billing.view",
};

type TaskStatus = "submitted" | "working" | "completed" | "failed";

interface TaskDoc {
  _id: ObjectId;
  organizationId: ObjectId;
  skill: string;
  resourceId?: string;
  status: TaskStatus;
  result?: unknown;
  /** Stored as null once a task finishes without an error. */
  error?: { code: string; message: string } | null;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function rpc(id: unknown, result: unknown): Response {
  return json({ jsonrpc: "2.0", id, result });
}

function rpcError(id: unknown, code: number, message: string, status = 200): Response {
  return json({ jsonrpc: "2.0", id, error: { code, message } }, status);
}

async function pollTask(
  db: Db,
  actor: ToolActor,
  task: TaskDoc,
  services?: ToolServices,
): Promise<TaskDoc> {
  if (task.status === "completed" || task.status === "failed" || !task.resourceId) {
    return task;
  }
  if (task.skill === "run-quick-compare") {
    const result = await executeTool(
      db,
      actor,
      "get_quick_compare",
      { matchId: task.resourceId },
      services,
    );
    if (!result.ok) {
      task.status = "failed";
      task.error = { code: result.code, message: result.message };
    } else {
      const status = (result.data as { status?: string }).status;
      if (status === "completed") task.status = "completed";
      else if (status === "failed" || status === "cancelled") task.status = "failed";
      else task.status = "working";
      task.result = result.data;
    }
  } else if (task.skill === "run-benchmark") {
    const result = await executeTool(
      db,
      actor,
      "get_benchmark",
      { benchmarkId: task.resourceId },
      services,
    );
    if (!result.ok) {
      task.status = "failed";
      task.error = { code: result.code, message: result.message };
    } else {
      const status = (result.data as { status?: string }).status;
      if (status === "completed") task.status = "completed";
      else if (status === "failed" || status === "cancelled") task.status = "failed";
      else task.status = "working";
      task.result = result.data;
    }
  }
  await db.collection<TaskDoc>(TASKS).updateOne(
    { _id: task._id },
    { $set: { status: task.status, result: task.result ?? null, error: task.error ?? null } },
  );
  return task;
}

export async function handleA2aRequest(
  request: Request,
  services?: ToolServices,
): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  if (!isApiKeyAuth(session)) {
    return json({ error: "A2A requires an organization API key", code: "MACHINE_AUTH_REQUIRED" }, 401);
  }

  const db = getMongoDb();
  const enabled = await assertApiAccessEnabled(db, session);
  if (enabled) return enabled;

  let body: { id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }

  const actor: ToolActor = {
    orgId: new ObjectId(session.apiKey.organizationId),
    userId: new ObjectId(session.user.id),
    headers: request.headers,
  };

  if (body.method === "tasks/get") {
    const id = (body.params?.id as string | undefined) ?? "";
    if (!ObjectId.isValid(id)) return rpcError(body.id, -32602, "Task id is invalid");
    const task = await db.collection<TaskDoc>(TASKS).findOne({
      _id: new ObjectId(id),
      organizationId: actor.orgId,
    });
    if (!task) return rpcError(body.id, -32001, "Task not found");
    const fresh = await pollTask(db, actor, task, services);
    return rpc(body.id, publicTask(fresh));
  }

  if (body.method !== "message/send") {
    return rpcError(body.id, -32601, "Method not found");
  }

  const message = body.params?.message as
    | { metadata?: { skill?: string; input?: Record<string, unknown> } }
    | undefined;
  const skill = message?.metadata?.skill;
  const input = message?.metadata?.input ?? {};
  if (!skill || !(skill in SKILL_PERMISSION)) {
    return rpcError(body.id, -32602, "message.metadata.skill is required");
  }

  const denied = await requireMachineAccess(
    db,
    session as ApiKeyAuthSession,
    actor.orgId,
    SKILL_PERMISSION[skill],
    request.headers,
  );
  if (denied) return denied;

  if (skill === "find-cheap-models" || skill === "billing") {
    const tool = skill === "billing" ? "get_credits" : "find_cheap_models";
    const result = await executeTool(db, actor, tool, input, services);
    const task: TaskDoc = {
      _id: new ObjectId(),
      organizationId: actor.orgId,
      skill,
      status: result.ok ? "completed" : "failed",
      result: result.ok ? result.data : undefined,
      error: result.ok ? undefined : { code: result.code, message: result.message },
    };
    await db.collection<TaskDoc>(TASKS).insertOne(task);
    return rpc(body.id, publicTask(task));
  }

  const tool = skill === "run-quick-compare" ? "run_quick_compare" : "run_benchmark";
  const result = await executeTool(db, actor, tool, input, services);
  const resourceId = result.ok
    ? String(
        (result.data as { matchId?: string; benchmarkId?: string }).matchId ??
          (result.data as { benchmarkId?: string }).benchmarkId ??
          "",
      )
    : undefined;
  const task: TaskDoc = {
    _id: new ObjectId(),
    organizationId: actor.orgId,
    skill,
    resourceId,
    status: result.ok ? "working" : "failed",
    result: result.ok ? result.data : undefined,
    error: result.ok ? undefined : { code: result.code, message: result.message },
  };
  await db.collection<TaskDoc>(TASKS).insertOne(task);
  return rpc(body.id, publicTask(task));
}

function publicTask(task: TaskDoc) {
  return {
    id: task._id.toString(),
    skill: task.skill,
    status: task.status,
    resourceId: task.resourceId ?? null,
    result: task.result ?? null,
    error: task.error ?? null,
  };
}
