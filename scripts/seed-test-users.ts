#!/usr/bin/env tsx
/**
 * Seeds test organizations and users for local dev and test databases.
 *
 * Creates:
 *   - 2 organizations (org1, org2)
 *   - 1 org_admin per org
 *   - 2 org_member users per org
 *
 * All users share password: testuser123
 * Email pattern: org1-admin1@org1.com, org1-user1@org1.com, etc.
 *
 * Run via: ./scripts/seed-test-users [dev|test|all]
 *   or: pnpm db:seed-test-users [dev|test|all]
 *
 * Requires RBAC seeds (pnpm db:seed) to have run first.
 */

import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { getDatabaseConfig } from "../src/lib/db-config.js";
import { AUTH_COLLECTIONS } from "../src/lib/modules/auth/auth.schema.js";
import {
  DEFAULT_BILLING_LIMITS,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_SETTINGS,
  ORGANIZATIONS_COLLECTION,
  type OrganizationDocument,
} from "../src/lib/modules/organization/organization.schema.js";
import { ensureDefaultTeamMembership } from "../src/lib/db/backfill-team-scoped-data.js";
import { OrganizationRepository } from "../src/lib/modules/organization/organization.repository.js";

const TEST_PASSWORD = "testuser123";

interface TestUserSpec {
  email: string;
  name: string;
  role: "org_admin" | "org_member";
}

interface TestOrgSpec {
  slug: string;
  name: string;
  users: TestUserSpec[];
}

const TEST_ORGS: TestOrgSpec[] = [
  {
    slug: "org1",
    name: "Organization 1",
    users: [
      { email: "org1-admin1@org1.com", name: "Org1 Admin 1", role: "org_admin" },
      { email: "org1-user1@org1.com", name: "Org1 User 1", role: "org_member" },
      { email: "org1-user2@org1.com", name: "Org1 User 2", role: "org_member" },
    ],
  },
  {
    slug: "org2",
    name: "Organization 2",
    users: [
      { email: "org2-admin1@org2.com", name: "Org2 Admin 1", role: "org_admin" },
      { email: "org2-user1@org2.com", name: "Org2 User 1", role: "org_member" },
      { email: "org2-user2@org2.com", name: "Org2 User 2", role: "org_member" },
    ],
  },
];

async function ensureBillingAccount(
  db: Db,
  orgId: ObjectId,
  plan: OrganizationDocument["plan"] = "free",
): Promise<void> {
  const existing = await db
    .collection("billingAccounts")
    .findOne({ organizationId: orgId });
  if (existing) return;

  const now = new Date();
  await db.collection("billingAccounts").insertOne({
    organizationId: orgId,
    plan,
    tier: plan,
    limits: DEFAULT_BILLING_LIMITS[plan],
    usage: {
      currentSeats: 0,
      evaluationsThisMonth: 0,
      datasetStorageUsedMb: 0,
    },
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    status: "active",
    trialEndsAt: null,
    currentPeriodEndsAt: null,
    createdAt: now,
    updatedAt: now,
  });
  console.log("  ✓ Created billing account");
}

async function ensureDefaultTeam(
  db: Db,
  orgId: ObjectId,
  createdBy: ObjectId,
): Promise<ObjectId> {
  const existing = await db.collection("teams").findOne({
    organizationId: orgId,
    slug: "general",
  });
  if (existing) return existing._id as ObjectId;

  const now = new Date();
  const result = await db.collection("teams").insertOne({
    organizationId: orgId,
    name: "General",
    slug: "general",
    description: "Default team",
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  console.log("  ✓ Created default team");
  return result.insertedId;
}

async function ensureUser(
  db: Db,
  spec: TestUserSpec,
  hashedPassword: string,
): Promise<ObjectId> {
  const usersCollection = db.collection(AUTH_COLLECTIONS.users);
  const accountsCollection = db.collection(AUTH_COLLECTIONS.accounts);

  const existing = await usersCollection.findOne({ email: spec.email });
  if (existing) {
    console.log(`  – User already exists: ${spec.email}`);
    return existing._id as ObjectId;
  }

  const now = new Date();
  const userId = new ObjectId();

  await usersCollection.insertOne({
    _id: userId,
    email: spec.email,
    name: spec.name,
    emailVerified: true,
    image: null,
    createdAt: now,
    updatedAt: now,
  });

  await accountsCollection.insertOne({
    _id: new ObjectId(),
    userId,
    providerId: "credential",
    accountId: userId,
    password: hashedPassword,
    createdAt: now,
    updatedAt: now,
  });

  console.log(`  ✓ Created user: ${spec.email}`);
  return userId;
}

async function ensureMembership(
  db: Db,
  userId: ObjectId,
  orgId: ObjectId,
  roleName: "org_admin" | "org_member",
  teamId: ObjectId | null = null,
): Promise<void> {
  const rolesCollection = db.collection("roles");
  const membershipsCollection = db.collection("memberships");

  const role = await rolesCollection.findOne({ name: roleName });
  if (!role) {
    throw new Error(
      `[seed-test-users] ${roleName} role not found. Run pnpm db:seed first.`,
    );
  }

  const existing = await membershipsCollection.findOne({
    userId,
    organizationId: orgId,
    teamId,
  });
  if (existing) return;

  const now = new Date();
  await membershipsCollection.insertOne({
    userId,
    organizationId: orgId,
    teamId,
    roleId: role._id,
    createdAt: now,
    updatedAt: now,
  });
}

async function ensureOrganization(
  db: Db,
  spec: TestOrgSpec,
  adminUserId: ObjectId,
): Promise<OrganizationDocument> {
  const orgRepo = new OrganizationRepository(db);
  let org = await orgRepo.findBySlug(spec.slug);

  if (!org) {
    org = await orgRepo.create(
      {
        name: spec.name,
        slug: spec.slug,
        plan: "free",
        ownerEmail: spec.users.find((u) => u.role === "org_admin")!.email,
      },
      adminUserId,
    );
    console.log(`  ✓ Created organization: ${spec.name} (${spec.slug})`);
  } else {
    console.log(`  – Organization already exists: ${spec.slug}`);
    if (!org.ownerId) {
      await db
        .collection(ORGANIZATIONS_COLLECTION)
        .updateOne({ _id: org._id }, { $set: { ownerId: adminUserId, updatedAt: new Date() } });
      org = { ...org, ownerId: adminUserId };
    }
  }

  await ensureBillingAccount(db, org._id);
  const defaultTeamId = await ensureDefaultTeam(db, org._id, adminUserId);

  await ensureMembership(db, adminUserId, org._id, "org_admin", null);

  const teamAdminRole = await db.collection("roles").findOne({ name: "team_admin" });
  if (!teamAdminRole) {
    throw new Error("[seed-test-users] team_admin role not found. Run pnpm db:seed first.");
  }
  const existingTeamMembership = await db.collection("memberships").findOne({
    userId: adminUserId,
    organizationId: org._id,
    teamId: defaultTeamId,
  });
  if (!existingTeamMembership) {
    const now = new Date();
    await db.collection("memberships").insertOne({
      userId: adminUserId,
      organizationId: org._id,
      teamId: defaultTeamId,
      roleId: teamAdminRole._id,
      createdAt: now,
      updatedAt: now,
    });
  }

  return org;
}

export async function seedTestUsers(db: Db): Promise<void> {
  const hashedPassword = await hashPassword(TEST_PASSWORD);

  console.log("[seed-test-users] Seeding test organizations and users …");

  for (const orgSpec of TEST_ORGS) {
    console.log(`\n[seed-test-users] ${orgSpec.slug}`);

    const adminSpec = orgSpec.users.find((u) => u.role === "org_admin");
    if (!adminSpec) {
      throw new Error(`[seed-test-users] No admin user defined for ${orgSpec.slug}`);
    }

    const adminUserId = await ensureUser(db, adminSpec, hashedPassword);
    const org = await ensureOrganization(db, orgSpec, adminUserId);

    for (const userSpec of orgSpec.users.filter((u) => u.role !== "org_admin")) {
      const userId = await ensureUser(db, userSpec, hashedPassword);
      await ensureMembership(db, userId, org._id, userSpec.role, null);
      await ensureDefaultTeamMembership(db, org._id, userId, userSpec.role);
    }
  }

  console.log("\n[seed-test-users] Done.");
  console.log(`[seed-test-users] Password for all users: ${TEST_PASSWORD}`);
}

async function main(): Promise<void> {
  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[seed-test-users] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    await seedTestUsers(client.db(dbName));
  } finally {
    await client.close();
    console.log("[seed-test-users] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[seed-test-users] Fatal error:", err);
  process.exit(1);
});
