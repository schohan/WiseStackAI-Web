import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { MEMBERSHIPS_COLLECTION, MEMBERSHIP_STATUS } from "../../../../modules/membership/membership.schema";
import { NotificationService } from "../../../../modules/notification/notification.service";
import { uniqueIds } from "../../../../modules/notification/notification-recipients";
import { BENCHMARKS_COLLECTION, type BenchmarkDocument } from "./benchmark.schema";

/**
 * Threaded discussion on a model decision. Top-level comments are threads that can be resolved
 * and reopened; replies hang one level below. Edits keep the earlier text, and deleting leaves a
 * placeholder so replies keep their context. Mentions notify in the app and by email.
 */

export const DECISION_COMMENTS_COLLECTION = "decisionComments";
export const COMMENT_MAX_LENGTH = 4000;
const MAX_MENTIONS = 20;

export interface DecisionCommentDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  benchmarkId: ObjectId;
  parentId: ObjectId | null;
  authorId: ObjectId;
  body: string;
  mentions: ObjectId[];
  /** Earlier versions, oldest first. */
  edits: Array<{ body: string; editedAt: Date }>;
  resolvedAt?: Date | null;
  resolvedBy?: ObjectId | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DecisionCommentView {
  id: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  body: string;
  mentions: Array<{ id: string; name: string }>;
  edited: boolean;
  edits: Array<{ body: string; editedAt: string }>;
  resolved: boolean;
  resolvedAt: string | null;
  resolvedByName: string | null;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export class DecisionCommentError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "VALIDATION_ERROR" | "FORBIDDEN" = "VALIDATION_ERROR",
  ) {
    super(message);
    this.name = "DecisionCommentError";
  }
}

interface Ctx {
  actorId: ObjectId;
  headers: Headers;
}

const ACTIVE = { $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }] };

function cleanBody(body: unknown): string {
  if (typeof body !== "string" || !body.trim()) throw new DecisionCommentError("Write a comment first.");
  const trimmed = body.trim();
  if (trimmed.length > COMMENT_MAX_LENGTH) {
    throw new DecisionCommentError(`Keep comments under ${COMMENT_MAX_LENGTH} characters.`);
  }
  return trimmed;
}

export class DecisionCommentService {
  private readonly comments;

  constructor(
    private readonly db: Db,
    private readonly orgId: ObjectId,
  ) {
    this.comments = db.collection<DecisionCommentDocument>(DECISION_COMMENTS_COLLECTION);
  }

  /** Active members of the org who can be mentioned, by name. */
  async mentionable(): Promise<Array<{ id: string; name: string }>> {
    const ids = await this.activeMemberIds();
    const names = await this.names(ids);
    return ids
      .map((id) => ({ id: id.toString(), name: names[id.toString()] ?? "Member" }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async list(benchmarkId: ObjectId): Promise<{ comments: DecisionCommentView[]; unresolved: number }> {
    await this.decision(benchmarkId);
    const docs = await this.comments
      .find({ organizationId: this.orgId, benchmarkId })
      .sort({ createdAt: 1 })
      .limit(1000)
      .toArray();
    const people = uniqueIds(docs.flatMap((doc) => [doc.authorId, doc.resolvedBy, ...doc.mentions]));
    const names = await this.names(people);
    const name = (id: ObjectId | null | undefined) => (id ? names[id.toString()] ?? "Former member" : null);
    return {
      comments: docs.map((doc) => ({
        id: doc._id.toString(),
        parentId: doc.parentId?.toString() ?? null,
        authorId: doc.authorId.toString(),
        authorName: name(doc.authorId)!,
        body: doc.deletedAt ? "" : doc.body,
        mentions: doc.deletedAt ? [] : doc.mentions.map((id) => ({ id: id.toString(), name: name(id)! })),
        edited: doc.edits.length > 0,
        edits: doc.deletedAt ? [] : doc.edits.map((edit) => ({ body: edit.body, editedAt: edit.editedAt.toISOString() })),
        resolved: Boolean(doc.resolvedAt),
        resolvedAt: doc.resolvedAt?.toISOString() ?? null,
        resolvedByName: name(doc.resolvedBy),
        deleted: Boolean(doc.deletedAt),
        createdAt: doc.createdAt.toISOString(),
        updatedAt: doc.updatedAt.toISOString(),
      })),
      unresolved: docs.filter((doc) => !doc.parentId && !doc.resolvedAt && !doc.deletedAt).length,
    };
  }

  async post(
    benchmarkId: ObjectId,
    input: { body: unknown; parentId?: unknown; mentions?: unknown },
    ctx: Ctx,
  ): Promise<DecisionCommentDocument> {
    const decision = await this.decision(benchmarkId);
    const body = cleanBody(input.body);
    let parentId: ObjectId | null = null;
    if (input.parentId !== undefined && input.parentId !== null) {
      if (typeof input.parentId !== "string" || !ObjectId.isValid(input.parentId)) {
        throw new DecisionCommentError("Reply to a comment on this decision.");
      }
      const parent = await this.comments.findOne({ _id: new ObjectId(input.parentId), organizationId: this.orgId, benchmarkId });
      if (!parent) throw new DecisionCommentError("The comment you replied to was not found.", "NOT_FOUND");
      // Replies stay one level deep: a reply to a reply joins the same thread.
      parentId = parent.parentId ?? parent._id;
    }
    const mentions = await this.validMentions(input.mentions, ctx.actorId);
    const now = new Date();
    const doc: DecisionCommentDocument = {
      _id: new ObjectId(),
      organizationId: this.orgId,
      benchmarkId,
      parentId,
      authorId: ctx.actorId,
      body,
      mentions,
      edits: [],
      createdAt: now,
      updatedAt: now,
    };
    await this.comments.insertOne(doc);
    // A reply to a resolved thread reopens it: the discussion isn't over.
    if (parentId) {
      await this.comments.updateOne({ _id: parentId, resolvedAt: { $ne: null } }, { $set: { resolvedAt: null, resolvedBy: null } });
    }
    await this.audit(ctx, doc, "create");
    await this.notifyMentions(decision, doc, mentions, ctx.actorId);
    return doc;
  }

  async edit(benchmarkId: ObjectId, commentId: ObjectId, input: { body: unknown; mentions?: unknown }, ctx: Ctx) {
    const comment = await this.own(benchmarkId, commentId, ctx);
    const body = cleanBody(input.body);
    if (body === comment.body) return comment;
    const mentions = await this.validMentions(input.mentions, ctx.actorId);
    const added = mentions.filter((id) => !comment.mentions.some((old) => old.equals(id)));
    const now = new Date();
    const updated = await this.comments.findOneAndUpdate(
      { _id: comment._id },
      {
        $set: { body, mentions, updatedAt: now },
        $push: { edits: { body: comment.body, editedAt: now } },
      },
      { returnDocument: "after" },
    );
    await this.audit(ctx, comment, "edit");
    if (added.length > 0 && updated) await this.notifyMentions(await this.decision(benchmarkId), updated, added, ctx.actorId);
    return updated!;
  }

  async remove(benchmarkId: ObjectId, commentId: ObjectId, ctx: Ctx): Promise<void> {
    const comment = await this.own(benchmarkId, commentId, ctx);
    const now = new Date();
    await this.comments.updateOne(
      { _id: comment._id },
      { $set: { deletedAt: now, updatedAt: now }, $push: { edits: { body: comment.body, editedAt: now } } },
    );
    await this.audit(ctx, comment, "delete");
  }

  async setResolved(benchmarkId: ObjectId, commentId: ObjectId, resolved: boolean, ctx: Ctx): Promise<void> {
    await this.decision(benchmarkId);
    const comment = await this.comments.findOne({ _id: commentId, organizationId: this.orgId, benchmarkId });
    if (!comment || comment.deletedAt) throw new DecisionCommentError("Comment not found.", "NOT_FOUND");
    if (comment.parentId) throw new DecisionCommentError("Resolve the thread, not a reply.");
    const now = new Date();
    await this.comments.updateOne(
      { _id: comment._id },
      { $set: resolved ? { resolvedAt: now, resolvedBy: ctx.actorId, updatedAt: now } : { resolvedAt: null, resolvedBy: null, updatedAt: now } },
    );
    await this.audit(ctx, comment, resolved ? "resolve" : "reopen");
  }

  private async decision(benchmarkId: ObjectId): Promise<BenchmarkDocument> {
    const decision = await this.db
      .collection<BenchmarkDocument>(BENCHMARKS_COLLECTION)
      .findOne({ _id: benchmarkId, organizationId: this.orgId });
    if (!decision) throw new DecisionCommentError("Decision not found.", "NOT_FOUND");
    return decision;
  }

  private async own(benchmarkId: ObjectId, commentId: ObjectId, ctx: Ctx): Promise<DecisionCommentDocument> {
    await this.decision(benchmarkId);
    const comment = await this.comments.findOne({ _id: commentId, organizationId: this.orgId, benchmarkId });
    if (!comment || comment.deletedAt) throw new DecisionCommentError("Comment not found.", "NOT_FOUND");
    if (!comment.authorId.equals(ctx.actorId)) {
      throw new DecisionCommentError("Only the author can change this comment.", "FORBIDDEN");
    }
    return comment;
  }

  private async activeMemberIds(): Promise<ObjectId[]> {
    const memberships = await this.db
      .collection<{ userId: ObjectId }>(MEMBERSHIPS_COLLECTION)
      .find({ organizationId: this.orgId, ...ACTIVE }, { projection: { userId: 1 } })
      .toArray();
    return uniqueIds(memberships.map((m) => m.userId));
  }

  /** Mentioned ids that are active members of this org, never the author. */
  private async validMentions(value: unknown, authorId: ObjectId): Promise<ObjectId[]> {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || !ObjectId.isValid(id))) {
      throw new DecisionCommentError("mentions must be a list of member ids");
    }
    if (value.length > MAX_MENTIONS) throw new DecisionCommentError(`Mention at most ${MAX_MENTIONS} people.`);
    const members = new Set((await this.activeMemberIds()).map(String));
    return uniqueIds(
      (value as string[]).filter((id) => members.has(id)).map((id) => new ObjectId(id)),
      [authorId],
    );
  }

  private async names(ids: ObjectId[]): Promise<Record<string, string>> {
    if (ids.length === 0) return {};
    const users = await this.db
      .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
      .find({ _id: { $in: ids } }, { projection: { name: 1, email: 1 } })
      .toArray();
    return Object.fromEntries(users.map((u) => [u._id.toString(), u.name || u.email || "Member"]));
  }

  private async audit(ctx: Ctx, comment: DecisionCommentDocument, event: "create" | "edit" | "delete" | "resolve" | "reopen") {
    await new AuditLogRepository(this.db).log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "decision.comment",
        resourceType: "decision_comment",
        resourceId: comment._id,
        after: { event, benchmarkId: comment.benchmarkId.toString(), parentId: comment.parentId?.toString() ?? null },
        headers: ctx.headers,
      }),
    );
  }

  private async notifyMentions(decision: BenchmarkDocument, comment: DecisionCommentDocument, mentions: ObjectId[], authorId: ObjectId) {
    if (mentions.length === 0) return;
    try {
      const author = (await this.names([authorId]))[authorId.toString()] ?? "Someone";
      const where = decision.kind === "decision" ? decision.recommendations?.projectName ?? decision.name : decision.name;
      await new NotificationService(this.db, this.orgId).publish({
        eventType: "decision.comment.mentioned",
        title: "You were mentioned on a model decision",
        message: `${author} mentioned you in a comment on ${where}.`,
        severity: "info",
        recipients: mentions,
        href: decision.projectId
          ? decision.kind === "decision"
            ? `/app/projects/${decision.projectId}/benchmark`
            : `/app/projects/${decision.projectId}/benchmark/${decision._id}`
          : `/app/benchmarks/${decision._id}`,
        data: { benchmarkId: decision._id.toString(), commentId: comment._id.toString() },
        webhookIdempotencyKey: `decision-comment:${comment._id}:${comment.updatedAt.getTime()}`,
      });
    } catch {
      // Best-effort: the comment is saved either way.
    }
  }
}
