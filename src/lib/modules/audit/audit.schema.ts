import type { ObjectId } from "mongodb";

// ── Collection ───────────────────────────────────────────────────────

export const AUDIT_LOGS_COLLECTION = "auditLogs";

// ── Actor types ──────────────────────────────────────────────────────

export type AuditActorType = "user" | "system" | "apikey";

export interface AuditActor {
  userId: ObjectId | null;
  type: AuditActorType;
}

// ── Actions ──────────────────────────────────────────────────────────

export const AUDIT_ACTIONS = [
  // Authentication
  "auth.login",
  "auth.logout",
  "auth.login_failed",

  // Organization lifecycle
  "org.create",
  "org.update",
  "org.suspend",
  "org.activate",
  "org.deactivate",

  // Team CRUD
  "team.create",
  "team.update",
  "team.delete",

  // Membership
  "member.invite",
  "member.accept",
  "member.role_change",
  "member.remove",
  "member.remove_user",
  "member.deactivate",
  "member.reactivate",
  "member.restore",

  // Project CRUD
  "project.create",
  "project.update",
  "project.delete",

  // Preset CRUD
  "preset.create",
  "preset.update",
  "preset.delete",

  // Model collection CRUD
  "collection.create",
  "collection.update",
  "collection.delete",

  // Dataset CRUD
  "dataset.create",
  "dataset.create.from_sample",
  "dataset.update",
  "dataset.delete",

  // Evaluation
  "evaluation.create",
  "evaluation.run",
  "evaluation.complete",
  "evaluation.cancel",
  "evaluation.share",
  "evaluation.export",

  // Model trials
  "modelMatcher.create",
  "modelMatcher.cancel",
  "modelMatcher.winner",
  "modelMatcher.judgment",

  // Recommendation
  "recommendation.generate",
  "recommendation.select",

  // Compliance
  "compliance.policy_create",
  "compliance.policy_update",
  "compliance.policy_delete",

  // Billing
  "billing.tier_change",
  "billing.payment",
  "billing.credit_add",
  "billing.credit_deduct",
  "billing.addon_enable",
  "billing.addon_cancel",

  // API key lifecycle
  "apikey.create",
  "apikey.revoke",
  "apikey.use",

  // Model registry (superadmin)
  "model.create",
  "model.update",
  "model.deprecate",
  "model.bulk_promote",
  "model.score_recompute",
  "model.score_boost",

  // System configuration
  "system.config_update",

  // Roles & permissions
  "role.create",
  "role.update",
  "role.delete",
  "permission.update",

  // User management
  "user.create",
  "user.update",
  "user.deactivate",
  "user.delete",
  "user.restore",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

// ── Metadata ─────────────────────────────────────────────────────────

export interface AuditMetadata {
  ip: string;
  userAgent: string;
  correlationId: string;
}

// ── Document interface ───────────────────────────────────────────────

export interface AuditLogEntry {
  _id: ObjectId;
  organizationId: ObjectId | null;
  actor: AuditActor;
  action: AuditAction;
  resourceType: string;
  resourceId: ObjectId | string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: AuditMetadata;
  timestamp: Date;
}

// ── Input type (for inserting — _id and timestamp are server-generated) ──

export interface CreateAuditLogInput {
  organizationId: ObjectId | null;
  actor: AuditActor;
  action: AuditAction;
  resourceType: string;
  resourceId: ObjectId | string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: AuditMetadata;
}

// ── Query options ────────────────────────────────────────────────────

export interface AuditLogQueryOptions {
  from?: Date;
  to?: Date;
  action?: AuditAction;
  actorId?: ObjectId;
  limit: number;
  offset: number;
}
