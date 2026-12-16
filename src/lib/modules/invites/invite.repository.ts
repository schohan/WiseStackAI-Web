import { randomBytes } from "node:crypto";
import { type Db, type Filter, ObjectId } from "mongodb";
import {
  INVITES_COLLECTION,
  type InviteDocument,
  type CreateInviteInput,
  type InviteQueryOptions,
} from "./invite.schema";

const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

export class InviteRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByToken(token: string): Promise<InviteDocument | null> {
    return this.db
      .collection<InviteDocument>(INVITES_COLLECTION)
      .findOne({ token });
  }

  async findByOrg(
    options: InviteQueryOptions,
  ): Promise<{ invites: InviteDocument[]; total: number }> {
    const filter: Filter<InviteDocument> = {
      organizationId: this.orgId,
      acceptedAt: null,
    };

    const [invites, total] = await Promise.all([
      this.db
        .collection<InviteDocument>(INVITES_COLLECTION)
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(options.offset)
        .limit(options.limit)
        .toArray(),
      this.db
        .collection<InviteDocument>(INVITES_COLLECTION)
        .countDocuments(filter),
    ]);

    return { invites, total };
  }

  async findPendingByEmail(email: string): Promise<InviteDocument | null> {
    return this.db
      .collection<InviteDocument>(INVITES_COLLECTION)
      .findOne({
        organizationId: this.orgId,
        email: email.toLowerCase(),
        acceptedAt: null,
        expiresAt: { $gt: new Date() },
      });
  }

  async findById(id: ObjectId): Promise<InviteDocument | null> {
    return this.db
      .collection<InviteDocument>(INVITES_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async create(input: CreateInviteInput): Promise<InviteDocument> {
    const now = new Date();
    const token = randomBytes(32).toString("hex");

    const doc: Omit<InviteDocument, "_id"> = {
      organizationId: this.orgId,
      teamId: input.teamId ?? null,
      email: input.email.toLowerCase(),
      role: input.role,
      token,
      invitedBy: input.invitedBy,
      expiresAt: new Date(now.getTime() + INVITE_EXPIRY_MS),
      acceptedAt: null,
      acceptedBy: null,
      createdAt: now,
    };

    const result = await this.db
      .collection(INVITES_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as InviteDocument;
  }

  async recordDelivery(id: ObjectId, delivery: Omit<InviteDocument["delivery"] & object, "attempts">): Promise<InviteDocument | null> {
    return this.db.collection<InviteDocument>(INVITES_COLLECTION).findOneAndUpdate(
      { _id: id, organizationId: this.orgId },
      [
        {
          $set: {
            delivery: {
              status: delivery.status,
              ...(delivery.reason ? { reason: delivery.reason } : {}),
              lastSentAt: delivery.lastSentAt,
              attempts: { $add: [{ $ifNull: ["$delivery.attempts", 0] }, 1] },
            },
          },
        },
      ],
      { returnDocument: "after" },
    );
  }

  /** A new token and a fresh expiry; links sent earlier stop working. */
  async reissue(id: ObjectId): Promise<InviteDocument | null> {
    return this.db.collection<InviteDocument>(INVITES_COLLECTION).findOneAndUpdate(
      { _id: id, organizationId: this.orgId, acceptedAt: null },
      { $set: { token: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() + INVITE_EXPIRY_MS) } },
      { returnDocument: "after" },
    );
  }

  async accept(
    token: string,
    acceptedBy: ObjectId,
  ): Promise<InviteDocument | null> {
    return this.db
      .collection<InviteDocument>(INVITES_COLLECTION)
      .findOneAndUpdate(
        { token, acceptedAt: null },
        { $set: { acceptedAt: new Date(), acceptedBy } },
        { returnDocument: "after" },
      );
  }

  async delete(id: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection(INVITES_COLLECTION)
      .deleteOne({ _id: id, organizationId: this.orgId });

    return result.deletedCount === 1;
  }
}

/** Pending, unexpired invites for an email in any organization. */
export async function findActiveInvitesByEmail(
  db: Db,
  email: string,
): Promise<InviteDocument[]> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return [];

  return db
    .collection<InviteDocument>(INVITES_COLLECTION)
    .find({
      email: normalized,
      acceptedAt: null,
      expiresAt: { $gt: new Date() },
    })
    .toArray();
}

/** The pending, unexpired invite with this token, if any. */
export async function findActiveInviteByToken(
  db: Db,
  token: string,
): Promise<InviteDocument | null> {
  return db.collection<InviteDocument>(INVITES_COLLECTION).findOne({
    token,
    acceptedAt: null,
    expiresAt: { $gt: new Date() },
  });
}
