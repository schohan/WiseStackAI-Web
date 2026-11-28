import { type Db, ObjectId } from "mongodb";
import { runMigrations, type Migration } from "../../db/migration-runner.js";
import { migration001InitSchema } from "../../db/migrations/001-init-schema.js";
import { migration002ProviderStatusActiveInactive } from "../../db/migrations/002-provider-status-active-inactive.js";
import { migration003EvaluationScenarios } from "../../db/migrations/003-evaluation-scenarios.js";
import { seed001Rbac, type Seed } from "../../db/seeds/001-rbac.js";
import { seed002Superadmin } from "../../db/seeds/002-superadmin.js";
import { seed003SystemConfig } from "../../db/seeds/003-system-config.js";
import { seed004BillingTiers } from "../../db/seeds/004-billing-tiers.js";
import { seed005ModelRegistry } from "../../db/seeds/005-model-registry.js";
import { seed006SuperadminDefaultOrg } from "../../db/seeds/006-superadmin-default-org.js";
import { seed014EvaluationScenarios } from "../../db/seeds/014-evaluation-scenarios.js";
import { seed016RbacSync } from "../../db/seeds/016-rbac-sync.js";
import { seed017PresetUpdateMemberRoles } from "../../db/seeds/017-preset-update-member-roles.js";
import { seed022BackfillBillingAccounts } from "../../db/seeds/022-backfill-billing-accounts.js";
import { seed023EvaluationApproveRbac } from "../../db/seeds/023-evaluation-approve-rbac.js";
import { AUTH_COLLECTIONS } from "../auth/auth.schema.js";
import { buildOrganizationOperationalView } from "./admin-operational.service.js";
import type { OrganizationOperationalView } from "./admin-operational.service.js";
import type { OrganizationDocument } from "../organization/organization.schema.js";

// ── Types ────────────────────────────────────────────────────────────

export interface ListOrganizationsOptions {
  limit: number;
  offset: number;
  search?: string;
}

export interface OrganizationSummary {
  _id: ObjectId;
  name: string;
  slug: string;
  status: string;
  plan: string;
  createdAt: Date;
  memberCount: number;
  billingStatus: string | null;
}

export interface OrganizationDetail {
  _id: ObjectId;
  name: string;
  slug: string;
  status: string;
  plan: string;
  createdAt: Date;
  updatedAt: Date;
  memberCount: number;
  teamCount: number;
  billing: Record<string, unknown> | null;
  operational: OrganizationOperationalView;
}

export interface PlatformHealth {
  totalOrganizations: number;
  totalUsers: number;
  activeSessions: number;
  recentErrors: number;
  timestamp: Date;
}

export interface ListUsersOptions {
  limit: number;
  offset: number;
  search?: string;
}

export interface UserSummary {
  _id: ObjectId;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt: Date;
}

interface MigrationResult {
  migrationsApplied: number;
}

interface SeedResult {
  seedsApplied: number;
}

// ── Constants ────────────────────────────────────────────────────────

const ALL_MIGRATIONS: Migration[] = [
  migration001InitSchema,
  migration002ProviderStatusActiveInactive,
  migration003EvaluationScenarios,
];
const ALL_SEEDS: Seed[] = [
  seed001Rbac,
  seed002Superadmin,
  seed003SystemConfig,
  seed004BillingTiers,
  seed005ModelRegistry,
  seed006SuperadminDefaultOrg,
  seed014EvaluationScenarios,
  seed016RbacSync,
  seed017PresetUpdateMemberRoles,
  seed022BackfillBillingAccounts,
  seed023EvaluationApproveRbac,
];
const SEEDS_COLLECTION = "_seeds";

// ── Service functions ────────────────────────────────────────────────

export async function listOrganizations(
  db: Db,
  options: ListOrganizationsOptions,
): Promise<{ organizations: OrganizationSummary[]; total: number }> {
  const filter: Record<string, unknown> = {
    kind: { $ne: "platform-examples" },
  };

  if (options.search) {
    filter.$or = [
      { name: { $regex: options.search, $options: "i" } },
      { slug: { $regex: options.search, $options: "i" } },
    ];
  }

  const [organizations, total] = await Promise.all([
    db
      .collection("organizations")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(options.offset)
      .limit(options.limit)
      .toArray(),
    db.collection("organizations").countDocuments(filter),
  ]);

  const orgIds = organizations.map((o) => o._id);

  const [memberCounts, billingAccounts] = await Promise.all([
    db
      .collection("memberships")
      .aggregate<{ _id: ObjectId; count: number }>([
        { $match: { organizationId: { $in: orgIds } } },
        { $group: { _id: "$organizationId", count: { $sum: 1 } } },
      ])
      .toArray(),
    db
      .collection("billingAccounts")
      .find({ organizationId: { $in: orgIds } })
      .toArray(),
  ]);

  const memberCountMap = new Map(memberCounts.map((m) => [m._id.toString(), m.count]));
  const billingMap = new Map(billingAccounts.map((b) => [b.organizationId.toString(), b]));

  const summaries: OrganizationSummary[] = organizations.map((org) => ({
    _id: org._id,
    name: org.name as string,
    slug: org.slug as string,
    status: (org.status as string) ?? "active",
    plan: (org.plan as string) ?? "free",
    createdAt: org.createdAt as Date,
    memberCount: memberCountMap.get(org._id.toString()) ?? 0,
    billingStatus: (billingMap.get(org._id.toString())?.status as string) ?? null,
  }));

  return { organizations: summaries, total };
}

export async function getOrganizationDetail(
  db: Db,
  orgId: string | ObjectId,
): Promise<OrganizationDetail | null> {
  const orgOid = typeof orgId === "string" ? new ObjectId(orgId) : orgId;

  const org = await db.collection("organizations").findOne({ _id: orgOid });
  if (!org) return null;

  const [memberCount, teamCount, billing] = await Promise.all([
    db.collection("memberships").countDocuments({ organizationId: orgOid }),
    db.collection("teams").countDocuments({ organizationId: orgOid }),
    db.collection("billingAccounts").findOne({ organizationId: orgOid }),
  ]);

  return {
    _id: org._id,
    name: org.name as string,
    slug: org.slug as string,
    status: (org.status as string) ?? "active",
    plan: (org.plan as string) ?? "free",
    createdAt: org.createdAt as Date,
    updatedAt: org.updatedAt as Date,
    memberCount,
    teamCount,
    billing: billing ? (billing as Record<string, unknown>) : null,
    operational: await buildOrganizationOperationalView(
      db,
      org as OrganizationDocument,
    ),
  };
}

export async function getPlatformHealth(db: Db): Promise<PlatformHealth> {
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [totalOrganizations, totalUsers, activeSessions, recentErrors] =
    await Promise.all([
      db.collection("organizations").countDocuments(),
      db.collection(AUTH_COLLECTIONS.users).countDocuments(),
      db
        .collection(AUTH_COLLECTIONS.sessions)
        .countDocuments({ expiresAt: { $gt: now } }),
      db
        .collection("auditLogs")
        .countDocuments({
          action: { $regex: /\.error$|_failed$/ },
          timestamp: { $gte: oneDayAgo },
        }),
    ]);

  return {
    totalOrganizations,
    totalUsers,
    activeSessions,
    recentErrors,
    timestamp: now,
  };
}

export async function listUsers(
  db: Db,
  options: ListUsersOptions,
): Promise<{ users: UserSummary[]; total: number }> {
  const filter: Record<string, unknown> = {};

  if (options.search?.trim()) {
    const search = options.search.trim();
    filter.$or = [
      { email: { $regex: search, $options: "i" } },
      { name: { $regex: search, $options: "i" } },
    ];
  }

  const [users, total] = await Promise.all([
    db
      .collection(AUTH_COLLECTIONS.users)
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(options.offset)
      .limit(options.limit)
      .project<{ _id: ObjectId; email: string; name: string; emailVerified: boolean; createdAt: Date }>({
        _id: 1,
        email: 1,
        name: 1,
        emailVerified: 1,
        createdAt: 1,
      })
      .toArray(),
    db.collection(AUTH_COLLECTIONS.users).countDocuments(filter),
  ]);

  const summaries: UserSummary[] = users.map((u) => ({
    _id: u._id,
    email: u.email,
    name: u.name,
    emailVerified: u.emailVerified,
    createdAt: u.createdAt,
  }));

  return { users: summaries, total };
}

export async function runAllMigrations(db: Db): Promise<MigrationResult> {
  const appliedBefore = await db
    .collection("_migrations")
    .countDocuments();

  await runMigrations(db, ALL_MIGRATIONS);

  const appliedAfter = await db
    .collection("_migrations")
    .countDocuments();

  return { migrationsApplied: appliedAfter - appliedBefore };
}

export async function runAllSeeds(db: Db): Promise<SeedResult> {
  const seedsCol = db.collection(SEEDS_COLLECTION);
  const applied = await seedsCol
    .find({}, { projection: { version: 1 } })
    .toArray();
  const appliedVersions = new Set(applied.map((r) => r.version as number));

  const sorted = [...ALL_SEEDS].sort((a, b) => a.version - b.version);
  const pending = sorted.filter((s) => !appliedVersions.has(s.version));

  for (const seed of pending) {
    await seed.run(db);
    await seedsCol.insertOne({
      name: seed.name,
      version: seed.version,
      appliedAt: new Date(),
    });
  }

  return { seedsApplied: pending.length };
}
