/** Members asking organization admins for more credits, and what the admins decide. */
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { orgMembersWithPermission } from "../../../../modules/notification/notification-recipients";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { PROJECTS_COLLECTION, type ProjectDocument } from "../../../../modules/projects/project.schema";
import { logger } from "../../../../shared/logger";
import { CREDIT_LIMITS_PAGE } from "./credit-limit-alert";
import {
  creditCapsFor,
  creditMonth,
  CREDIT_REQUESTS_COLLECTION,
  MAX_CREDIT_LIMIT,
  type CreditRequestDocument,
} from "./credit-limits";
import { CREDIT_REQUEST_TEXT_MAX, REQUEST_CREDITS_HASH, type CreditRequestScope } from "./credit-limit-view";

export class CreditRequestError extends Error {
  constructor(
    message: string,
    public readonly code: "VALIDATION_ERROR" | "ALREADY_REQUESTED" | "NOT_OPEN" = "VALIDATION_ERROR",
  ) {
    super(message);
    this.name = "CreditRequestError";
  }
}

interface RequestContext {
  headers: Headers;
  actorId: ObjectId;
}

/** A request as an organization admin sees it. */
export interface OpenCreditRequest {
  id: string;
  scope: CreditRequestScope;
  requestedBy: string;
  projectName: string | null;
  amount: number;
  reason: string | null;
  createdAt: string;
}

/** Still waiting for an answer. One about a limit is for its month only. */
const openNow = () => ({ status: "open" as const, month: { $in: [null, creditMonth()] } });

function wholeCredits(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_CREDIT_LIMIT) {
    throw new CreditRequestError(`Enter a whole number of credits from 1 to ${MAX_CREDIT_LIMIT.toLocaleString("en-US")}.`);
  }
  return value;
}

function shortText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.trim().length > CREDIT_REQUEST_TEXT_MAX) {
    throw new CreditRequestError(`Use at most ${CREDIT_REQUEST_TEXT_MAX} characters.`);
  }
  return value.trim() || undefined;
}

const credits = (amount: number) => `${amount.toLocaleString("en-US")} ${amount === 1 ? "credit" : "credits"}`;

async function namesOf(db: Db, orgId: ObjectId, requests: Pick<CreditRequestDocument, "userId" | "scope" | "targetId">[]) {
  const projectIds = requests.filter((row) => row.scope === "project").map((row) => row.targetId);
  const [users, projects] = await Promise.all([
    db
      .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
      .find({ _id: { $in: requests.map((row) => row.userId) } }, { projection: { name: 1, email: 1 } })
      .toArray(),
    db
      .collection<ProjectDocument>(PROJECTS_COLLECTION)
      .find({ _id: { $in: projectIds }, organizationId: orgId }, { projection: { name: 1 } })
      .toArray(),
  ]);
  return {
    person: (id: ObjectId) => {
      const user = users.find((row) => row._id.equals(id));
      return user?.name?.trim() || user?.email || "A former member";
    },
    project: (id: ObjectId) => projects.find((row) => row._id.equals(id))?.name ?? "A deleted project",
  };
}

/** A notice that can't be sent must not undo the request or the decision. */
async function notify(db: Db, orgId: ObjectId, input: Parameters<NotificationService["publish"]>[0]): Promise<void> {
  try {
    await new NotificationService(db, orgId).publish(input);
  } catch (err) {
    logger.error({ err, orgId: orgId.toString() }, "credit request notice not sent");
  }
}

/** Asks for a higher limit this month, or for credits when the organization's balance is what ran out. */
export async function requestCredits(
  db: Db,
  orgId: ObjectId,
  input: { scope?: unknown; projectId?: ObjectId | null; amount?: unknown; reason?: unknown },
  ctx: RequestContext,
): Promise<void> {
  const { scope } = input;
  if (scope !== "person" && scope !== "project" && scope !== "balance") {
    throw new CreditRequestError("scope must be person, project or balance");
  }
  const amount = wholeCredits(input.amount);
  const reason = shortText(input.reason);
  let targetId = orgId;
  if (scope !== "balance") {
    const caps = await creditCapsFor(db, orgId, { userId: ctx.actorId, projectId: input.projectId });
    const cap = caps.find((row) => row.scope === scope);
    if (!cap) throw new CreditRequestError(`There is no monthly limit on ${scope === "person" ? "you" : "this project"} to raise.`);
    targetId = cap.targetId;
  }
  const request: CreditRequestDocument = {
    _id: new ObjectId(),
    organizationId: orgId,
    userId: ctx.actorId,
    scope,
    targetId,
    amount,
    ...(reason ? { reason } : {}),
    month: scope === "balance" ? null : creditMonth(),
    status: "open",
    createdAt: new Date(),
  };
  try {
    await db.collection<CreditRequestDocument>(CREDIT_REQUESTS_COLLECTION).insertOne(request);
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      throw new CreditRequestError("You already asked. An organization admin will answer.", "ALREADY_REQUESTED");
    }
    throw err;
  }

  await audit(db, request, ctx, "billing.credit_request", { amount });
  const name = await namesOf(db, orgId, [request]);
  const who = name.person(ctx.actorId);
  await notify(db, orgId, {
    eventType: "credits.requested",
    title: `${who} asks for ${credits(amount)}`,
    message:
      scope === "balance"
        ? "Your organization is short of credits. Add some, or decline."
        : `${scope === "person" ? "For their own monthly limit" : `For the monthly limit of ${name.project(targetId)}`}. Approving raises it for this month only.`,
    href: `${CREDIT_LIMITS_PAGE}#requests`,
    severity: "warning",
    data: { requestId: request._id.toString(), scope, targetId: targetId.toString(), amount },
    recipients: await orgMembersWithPermission(db, orgId, "billing.manage"),
  });
}

function audit(
  db: Db,
  request: CreditRequestDocument,
  ctx: RequestContext,
  action: "billing.credit_request" | "billing.credit_request_decide",
  after: Record<string, unknown>,
) {
  return new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: request.organizationId,
      actor: { userId: ctx.actorId, type: "user" },
      action,
      resourceType: "billingAccount",
      resourceId: null,
      before: null,
      after: { requestId: request._id.toString(), scope: request.scope, targetId: request.targetId.toString(), ...after },
      headers: ctx.headers,
    }),
  );
}

/** Requests waiting for an organization admin, oldest first. */
export async function openCreditRequests(db: Db, orgId: ObjectId): Promise<OpenCreditRequest[]> {
  const rows = await db
    .collection<CreditRequestDocument>(CREDIT_REQUESTS_COLLECTION)
    .find({ organizationId: orgId, ...openNow() })
    .sort({ createdAt: 1 })
    .toArray();
  const name = await namesOf(db, orgId, rows);
  return rows.map((row) => ({
    id: row._id.toString(),
    scope: row.scope,
    requestedBy: name.person(row.userId),
    projectName: row.scope === "project" ? name.project(row.targetId) : null,
    amount: row.amount,
    reason: row.reason ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** What someone already asked for and is waiting on: for themselves, the organization, or this project. */
export async function requestedScopes(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  projectId?: ObjectId | null,
): Promise<CreditRequestScope[]> {
  const rows = await db
    .collection<CreditRequestDocument>(CREDIT_REQUESTS_COLLECTION)
    .find({ organizationId: orgId, userId, ...openNow() })
    .toArray();
  return rows.filter((row) => row.scope !== "project" || (projectId && row.targetId.equals(projectId))).map((row) => row.scope);
}

/**
 * Answers a request, once. Approving raises the limit for this month; `credits` may differ from what was
 * asked. A request for the organization's balance is marked done instead: nothing here buys credits.
 */
export async function decideCreditRequest(
  db: Db,
  orgId: ObjectId,
  requestId: ObjectId,
  input: { decision?: unknown; credits?: unknown; note?: unknown },
  ctx: RequestContext,
): Promise<void> {
  const { decision } = input;
  if (decision !== "approve" && decision !== "decline" && decision !== "done") {
    throw new CreditRequestError("decision must be approve, decline or done");
  }
  const approvedCredits = decision === "approve" ? wholeCredits(input.credits) : undefined;
  const note = shortText(input.note);
  const status = ({ approve: "approved", decline: "declined", done: "done" } as const)[decision];
  const request = await db.collection<CreditRequestDocument>(CREDIT_REQUESTS_COLLECTION).findOneAndUpdate(
    {
      _id: requestId,
      organizationId: orgId,
      ...openNow(),
      ...(decision === "approve" ? { scope: { $ne: "balance" as const } } : decision === "done" ? { scope: "balance" as const } : {}),
    },
    {
      $set: {
        status,
        decidedBy: ctx.actorId,
        decidedAt: new Date(),
        ...(approvedCredits ? { approvedCredits } : {}),
        ...(note ? { note } : {}),
      },
    },
    { returnDocument: "after" },
  );
  if (!request) throw new CreditRequestError("This request was already answered, or its month is over.", "NOT_OPEN");

  await audit(db, request, ctx, "billing.credit_request_decide", { status, ...(approvedCredits ? { approvedCredits } : {}) });
  const target = request.scope === "project" ? (await namesOf(db, orgId, [request])).project(request.targetId) : null;
  const what =
    decision === "approve"
      ? `${target ? `The limit of ${target}` : "Your limit"} is ${credits(approvedCredits!)} higher until the end of this month (UTC).`
      : decision === "done"
        ? "An organization admin dealt with your request. The balance is in the account menu."
        : `An organization admin declined your request for ${credits(request.amount)}${target ? ` for ${target}` : ""}.`;
  await notify(db, orgId, {
    eventType: "credits.request_decided",
    title:
      decision === "approve"
        ? `You can use ${approvedCredits!.toLocaleString("en-US")} more credits`
        : decision === "done" ? "Your credit request is done" : "Your credit request was declined",
    message: note ? `${what} They wrote: ${note}` : what,
    href: decision === "decline" ? `/app${REQUEST_CREDITS_HASH}` : "/app",
    severity: "info",
    data: { requestId: request._id.toString(), scope: request.scope, status, approvedCredits: approvedCredits ?? null },
    recipients: [request.userId],
  });
}
