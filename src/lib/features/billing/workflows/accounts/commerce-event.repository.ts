import { type ClientSession, type Db, type Filter, MongoServerError, ObjectId } from "mongodb";
import type { UserDocument } from "../../../../modules/auth/auth.schema";
import {
  BILLING_COMMERCE_EVENTS_COLLECTION,
  type BillingCommerceEventDocument,
  type CommerceEventKind,
  type CommerceEventListFilters,
  type CommerceEventView,
  type RecordCommerceEventInput,
} from "./commerce-event.schema";

const MAX_LIMIT = 100;
const NOTE_MAX = 500;
const KEY_MAX = 200;

const indexReady = new WeakMap<Db, Promise<void>>();

/** Call before a transaction that records an event: indexes can't be built inside one. */
export function ensureCommerceEventIndexes(db: Db): Promise<void> {
  const existing = indexReady.get(db);
  if (existing) return existing;

  const pending = (async () => {
    const col = db.collection(BILLING_COMMERCE_EVENTS_COLLECTION);
    await col.createIndex({ organizationId: 1, createdAt: -1 });
    await col.createIndex(
      { idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
      },
    );
    await col.createIndex({ organizationId: 1, kind: 1, referenceId: 1 });
  })().catch((err) => {
    indexReady.delete(db);
    throw err;
  });

  indexReady.set(db, pending);
  return pending;
}

function isDuplicateKey(err: unknown): boolean {
  return err instanceof MongoServerError && err.code === 11000;
}

function cleanText(value: string | null | undefined, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function assertRecordable(input: RecordCommerceEventInput): void {
  const takesAway = input.kind === "admin_adjustment";
  if (!Number.isInteger(input.creditsAdded) || (input.creditsAdded < 0 && !takesAway)) {
    throw new Error("creditsAdded must be a whole number, negative only for an admin adjustment");
  }
  if (
    input.amountCents != null &&
    (!Number.isInteger(input.amountCents) || input.amountCents < 0)
  ) {
    throw new Error("amountCents must be a non-negative integer or null");
  }
}

const REFERENCE_DEDUPE_KINDS = new Set<CommerceEventKind>([
  "credit_purchase",
  "subscription_renewal",
  "payment_failed",
]);

async function settlePending(
  db: Db,
  existing: BillingCommerceEventDocument,
  input: RecordCommerceEventInput,
  session?: ClientSession,
): Promise<BillingCommerceEventDocument> {
  if (existing.paymentStatus !== "pending" || input.paymentStatus === "pending") {
    return existing;
  }

  const settledAt = new Date();
  const updated = await db
    .collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION)
    .findOneAndUpdate(
      { _id: existing._id, paymentStatus: "pending" },
      {
        $set: {
          paymentStatus: input.paymentStatus,
          creditsAdded: input.creditsAdded,
          amountCents: input.amountCents ?? existing.amountCents,
          currency: cleanText(input.currency, 8)?.toLowerCase() ?? existing.currency,
          referenceId: cleanText(input.referenceId, KEY_MAX) ?? existing.referenceId,
          note: cleanText(input.note, NOTE_MAX) ?? existing.note,
          packId: cleanText(input.packId, 64) ?? existing.packId,
          settledAt,
        },
      },
      { returnDocument: "after", session },
    );

  return updated ?? { ...existing, paymentStatus: input.paymentStatus, settledAt };
}

/**
 * Insert a commercial event, or settle an existing pending row with the same key.
 * Webhook retries return the original row. With `session`, it is part of that transaction.
 */
export async function recordCommerceEvent(
  db: Db,
  input: RecordCommerceEventInput,
  session?: ClientSession,
): Promise<BillingCommerceEventDocument> {
  assertRecordable(input);
  await ensureCommerceEventIndexes(db);

  const col = db.collection<BillingCommerceEventDocument>(
    BILLING_COMMERCE_EVENTS_COLLECTION,
  );
  const idempotencyKey = cleanText(input.idempotencyKey, KEY_MAX);
  const referenceId = cleanText(input.referenceId, KEY_MAX);

  if (idempotencyKey) {
    const existing = await col.findOne({ idempotencyKey }, { session });
    if (existing) return settlePending(db, existing, input, session);
  }

  if (referenceId && REFERENCE_DEDUPE_KINDS.has(input.kind)) {
    const existing = await col.findOne(
      { organizationId: input.organizationId, kind: input.kind, referenceId },
      { session },
    );
    if (existing) return settlePending(db, existing, input, session);
  }

  const now = new Date();
  const doc: Omit<BillingCommerceEventDocument, "_id"> = {
    organizationId: input.organizationId,
    kind: input.kind,
    source: input.source,
    paymentStatus: input.paymentStatus,
    creditsAdded: input.creditsAdded,
    amountCents: input.amountCents ?? null,
    currency: cleanText(input.currency, 8)?.toLowerCase() ?? null,
    packId: cleanText(input.packId, 64),
    planFrom: cleanText(input.planFrom, 32),
    planTo: cleanText(input.planTo, 32),
    actorUserId: input.actorUserId ?? null,
    idempotencyKey,
    referenceId,
    note: cleanText(input.note, NOTE_MAX),
    ...(input.automatic && { automatic: true }),
    createdAt: now,
    settledAt: input.paymentStatus === "pending" ? null : now,
  };

  try {
    const _id = new ObjectId();
    await col.insertOne({ _id, ...doc }, { session });
    return { _id, ...doc };
  } catch (err) {
    // Inside a transaction the duplicate has already ended it; the caller's retry finds the row.
    if (!session && isDuplicateKey(err) && idempotencyKey) {
      const existing = await col.findOne({ idempotencyKey });
      if (existing) return settlePending(db, existing, input);
    }
    throw err;
  }
}

export function toCommerceEventView(
  doc: BillingCommerceEventDocument,
  actor?: { email?: string | null; name?: string | null } | null,
): CommerceEventView {
  return {
    id: doc._id.toString(),
    organizationId: doc.organizationId.toString(),
    kind: doc.kind,
    source: doc.source,
    paymentStatus: doc.paymentStatus,
    creditsAdded: doc.creditsAdded,
    amountCents: doc.amountCents,
    currency: doc.currency,
    packId: doc.packId,
    planFrom: doc.planFrom,
    planTo: doc.planTo,
    actorUserId: doc.actorUserId ? doc.actorUserId.toString() : null,
    actorEmail: actor?.email ?? null,
    actorName: actor?.name ?? null,
    automatic: doc.automatic ?? false,
    referenceId: doc.referenceId,
    note: doc.note,
    createdAt: doc.createdAt.toISOString(),
    settledAt: doc.settledAt ? doc.settledAt.toISOString() : null,
    refundedCents: doc.reversal?.refundedCents ?? 0,
    creditsRemoved: (doc.reversal?.refundedCredits ?? 0) + (doc.reversal?.disputedCredits ?? 0),
    dispute: doc.reversal?.dispute ?? null,
  };
}

/** One purchase by the key it was recorded with, if it belongs to this organization. */
export function findCommerceEventByKey(
  db: Db,
  organizationId: ObjectId,
  idempotencyKey: string,
): Promise<BillingCommerceEventDocument | null> {
  return db
    .collection<BillingCommerceEventDocument>(BILLING_COMMERCE_EVENTS_COLLECTION)
    .findOne({ organizationId, idempotencyKey });
}

export async function listCommerceEvents(
  db: Db,
  organizationId: ObjectId,
  filters: CommerceEventListFilters = {},
): Promise<{ events: CommerceEventView[]; total: number; limit: number; offset: number }> {
  await ensureCommerceEventIndexes(db);

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, filters.limit ?? 25),
  );
  const offset = Math.max(0, filters.offset ?? 0);
  const query: Filter<BillingCommerceEventDocument> = { organizationId };
  if (filters.settledOnly) query.paymentStatus = { $ne: "pending" };
  if (filters.kind) query.kind = filters.kind;
  if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;

  const col = db.collection<BillingCommerceEventDocument>(
    BILLING_COMMERCE_EVENTS_COLLECTION,
  );
  const [docs, total] = await Promise.all([
    col.find(query).sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).toArray(),
    col.countDocuments(query),
  ]);

  const actorIds = [
    ...new Map(
      docs.flatMap((doc) =>
        doc.actorUserId ? [[doc.actorUserId.toString(), doc.actorUserId] as const] : [],
      ),
    ).values(),
  ];
  const users = actorIds.length
    ? await db
        .collection<UserDocument>("users")
        .find({ _id: { $in: actorIds } }, { projection: { email: 1, name: 1 } })
        .toArray()
    : [];
  const actors = new Map(users.map((user) => [user._id.toString(), user]));

  return {
    events: docs.map((doc) =>
      toCommerceEventView(
        doc,
        doc.actorUserId ? actors.get(doc.actorUserId.toString()) : null,
      ),
    ),
    total,
    limit,
    offset,
  };
}
