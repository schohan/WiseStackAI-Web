import { type Db, type Filter, ObjectId } from "mongodb";
import {
  MEMBERSHIPS_COLLECTION,
  MEMBERSHIP_STATUS,
  type MembershipDocument,
  type MembershipWithDetails,
  type CreateMembershipInput,
  type MembershipQueryOptions,
  type MemberTeamSummary,
} from "./membership.schema";

/** Filter for memberships that grant access (active only). Treats missing status as active. */
const ACTIVE_ONLY: Filter<MembershipDocument> = {
  $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
};

export class MembershipRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByUser(userId: ObjectId): Promise<MembershipDocument[]> {
    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .find({ userId, organizationId: this.orgId, ...ACTIVE_ONLY })
      .toArray();
  }

  /**
   * Returns team memberships (teamId, teamName, roleName) for the given user IDs in this org.
   * Used to enrich org members list with "teams this user belongs to".
   */
  async findTeamSummariesByUserIds(
    userIds: ObjectId[],
  ): Promise<{ userId: ObjectId; teams: MemberTeamSummary[] }[]> {
    if (userIds.length === 0) return [];

    const results = await this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .aggregate<{ userId: ObjectId; teams: MemberTeamSummary[] }>([
        {
          $match: {
            organizationId: this.orgId,
            teamId: { $ne: null },
            userId: { $in: userIds },
            ...ACTIVE_ONLY,
          },
        },
        {
          $lookup: {
            from: "teams",
            localField: "teamId",
            foreignField: "_id",
            as: "_team",
          },
        },
        {
          $lookup: {
            from: "roles",
            localField: "roleId",
            foreignField: "_id",
            as: "_role",
          },
        },
        { $unwind: { path: "$_team", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$_role", preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: "$userId",
            teams: {
              $push: {
                teamId: { $toString: "$teamId" },
                teamName: { $ifNull: ["$_team.name", "—"] },
                roleName: { $ifNull: ["$_role.name", "—"] },
              },
            },
          },
        },
        {
          $project: {
            userId: "$_id",
            teams: 1,
            _id: 0,
          },
        },
      ])
      .toArray();

    return results.map((r) => ({
      userId: r.userId,
      teams: r.teams.map((t) => ({
        teamId: t.teamId,
        teamName: t.teamName ?? "—",
        roleName: t.roleName ?? "—",
      })),
    }));
  }

  async findByOrg(
    options: MembershipQueryOptions,
  ): Promise<{ members: MembershipWithDetails[]; total: number }> {
    const includeInactive = options.includeInactive === true;
    const filter: Filter<MembershipDocument> = {
      organizationId: this.orgId,
      teamId: null,
      ...(includeInactive ? {} : ACTIVE_ONLY),
    };

    const [members, total] = await Promise.all([
      this.db
        .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
        .aggregate<MembershipWithDetails>([
          { $match: filter },
          { $sort: { createdAt: -1 } },
          { $skip: options.offset },
          { $limit: options.limit },
          {
            $lookup: {
              from: "users",
              localField: "userId",
              foreignField: "_id",
              as: "_user",
            },
          },
          {
            $lookup: {
              from: "roles",
              localField: "roleId",
              foreignField: "_id",
              as: "_role",
            },
          },
          { $unwind: { path: "$_user", preserveNullAndEmptyArrays: true } },
          { $unwind: { path: "$_role", preserveNullAndEmptyArrays: true } },
          {
            $addFields: {
              user: {
                id: { $toString: "$_user._id" },
                name: "$_user.name",
                email: "$_user.email",
                image: "$_user.image",
              },
              role: {
                name: "$_role.name",
                scope: "$_role.scope",
                description: "$_role.description",
              },
            },
          },
          { $project: { _user: 0, _role: 0 } },
        ])
        .toArray(),
      this.db
        .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
        .countDocuments(filter),
    ]);

    return { members, total };
  }

  async findByTeam(
    teamId: ObjectId,
  ): Promise<MembershipWithDetails[]> {
    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .aggregate<MembershipWithDetails>([
        { $match: { organizationId: this.orgId, teamId, ...ACTIVE_ONLY } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: "users",
            localField: "userId",
            foreignField: "_id",
            as: "_user",
          },
        },
        {
          $lookup: {
            from: "roles",
            localField: "roleId",
            foreignField: "_id",
            as: "_role",
          },
        },
        { $unwind: { path: "$_user", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$_role", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            user: {
              id: { $toString: "$_user._id" },
              name: "$_user.name",
              email: "$_user.email",
              image: "$_user.image",
            },
            role: {
              name: "$_role.name",
              scope: "$_role.scope",
              description: "$_role.description",
            },
          },
        },
        { $project: { _user: 0, _role: 0 } },
      ])
      .toArray();
  }

  async findOne(
    userId: ObjectId,
    teamId?: ObjectId | null,
  ): Promise<MembershipDocument | null> {
    const filter: Filter<MembershipDocument> = {
      userId,
      organizationId: this.orgId,
      teamId: teamId ?? null,
      ...ACTIVE_ONLY,
    };

    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .findOne(filter);
  }

  async findById(id: ObjectId): Promise<MembershipDocument | null> {
    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async findByIdWithDetails(
    id: ObjectId,
  ): Promise<MembershipWithDetails | null> {
    const results = await this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .aggregate<MembershipWithDetails>([
        { $match: { _id: id, organizationId: this.orgId } },
        {
          $lookup: {
            from: "users",
            localField: "userId",
            foreignField: "_id",
            as: "_user",
          },
        },
        {
          $lookup: {
            from: "roles",
            localField: "roleId",
            foreignField: "_id",
            as: "_role",
          },
        },
        { $unwind: { path: "$_user", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$_role", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            user: {
              id: { $toString: "$_user._id" },
              name: "$_user.name",
              email: "$_user.email",
              image: "$_user.image",
            },
            role: {
              name: "$_role.name",
              scope: "$_role.scope",
              description: "$_role.description",
            },
          },
        },
        { $project: { _user: 0, _role: 0 } },
      ])
      .toArray();

    return results[0] ?? null;
  }

  async create(input: CreateMembershipInput): Promise<MembershipDocument> {
    const now = new Date();
    const doc = {
      organizationId: this.orgId,
      userId: input.userId,
      roleId: input.roleId,
      teamId: input.teamId ?? null,
      status: MEMBERSHIP_STATUS.active,
      createdAt: now,
      updatedAt: now,
    };

    const result = await this.db
      .collection(MEMBERSHIPS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as MembershipDocument;
  }

  /**
   * Makes this membership active with this role. Creates it, or brings back the person's
   * removed or deactivated row for the same org and team (a member invited again).
   */
  async activate(input: CreateMembershipInput): Promise<MembershipDocument> {
    const now = new Date();
    const doc = await this.db
      .collection(MEMBERSHIPS_COLLECTION)
      .findOneAndUpdate(
        { organizationId: this.orgId, userId: input.userId, teamId: input.teamId ?? null },
        {
          $set: { roleId: input.roleId, status: MEMBERSHIP_STATUS.active, updatedAt: now },
          $unset: { deletedAt: "", deactivatedAt: "" },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true, returnDocument: "after" },
      );
    return doc as unknown as MembershipDocument;
  }

  async updateRole(
    membershipId: ObjectId,
    newRoleId: ObjectId,
  ): Promise<MembershipDocument | null> {
    const result = await this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .findOneAndUpdate(
        { _id: membershipId, organizationId: this.orgId },
        { $set: { roleId: newRoleId, updatedAt: new Date() } },
        { returnDocument: "after" },
      );

    return result ?? null;
  }

  async delete(membershipId: ObjectId): Promise<boolean> {
    const result = await this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .deleteOne({ _id: membershipId, organizationId: this.orgId });

    return result.deletedCount === 1;
  }

  async deleteAllForUser(userId: ObjectId): Promise<number> {
    const result = await this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .deleteMany({ userId, organizationId: this.orgId });

    return result.deletedCount;
  }

  async setStatus(
    membershipId: ObjectId,
    status: MembershipDocument["status"],
    extra: { deactivatedAt?: Date; deletedAt?: Date } = {},
  ): Promise<MembershipDocument | null> {
    const update: Record<string, unknown> = {
      status,
      updatedAt: new Date(),
      ...extra,
    };
    if (status === MEMBERSHIP_STATUS.active) {
      update.deactivatedAt = null;
      update.deletedAt = null;
    }
    const result = await this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .findOneAndUpdate(
        { _id: membershipId, organizationId: this.orgId },
        { $set: update },
        { returnDocument: "after" },
      );
    return result ?? null;
  }

  async findByIdIncludeInactive(
    id: ObjectId,
  ): Promise<MembershipDocument | null> {
    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .findOne({ _id: id, organizationId: this.orgId });
  }

  async countOrgAdmins(): Promise<number> {
    const orgAdminRole = await this.db
      .collection("roles")
      .findOne({ name: "org_admin" });

    if (!orgAdminRole) return 0;

    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .countDocuments({
        organizationId: this.orgId,
        teamId: null,
        roleId: orgAdminRole._id,
        ...ACTIVE_ONLY,
      });
  }

  async countOrgMembers(): Promise<number> {
    return this.db
      .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
      .countDocuments({ organizationId: this.orgId, ...ACTIVE_ONLY });
  }
}
