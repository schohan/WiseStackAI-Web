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
  "auth.password_change",
  "auth.password_reset_requested",
  "auth.password_reset",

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
  "evaluation.failed",
  "evaluation.cancel",
  "evaluation.update",
  "evaluation.run.create",
  "evaluation.champion.accept",
  "evaluation.champion.propose",
  "evaluation.champion.approve",
  "evaluation.champion.reject",
  "evaluation.share",
  "evaluation.export",
  "evaluation.archive",
  "evaluation.restore",
  "evaluation.delete",
  "evaluation.governance.configure",

  // Model trials
  "modelMatcher.create",
  "modelMatcher.cancel",
  "modelMatcher.winner",
  "modelMatcher.judgment",
  "modelmatcher.create",
  "modelmatcher.cancel",
  "modelmatcher.winner",
  "modelmatcher.judgment",
  "modelmatcher.archive",
  "modelmatcher.restore",
  "modelmatcher.delete",
  "modelmatcher.rerun",
  "modelmatcher.failed",
  "quickprompt.create",

  // Golden synthesis
  "dataset.synthesis.started",
  "dataset.synthesis.committed",
  "dataset.synthesis.cancelled",
  "dataset.synthesis.failed",

  // Prompt library
  "prompt.create",
  "prompt.update",
  "prompt.delete",

  // Recommendation
  "recommendation.generate",
  "recommendation.select",

  // Drift monitoring
  "drift.config.update",
  "drift.alert.create",
  "drift.alert.acknowledge",
  "drift.alert.dismiss",
  "drift.alert.challenger_add",
  "drift.alert.re_evaluate",

  // Outbound webhooks
  "webhook.create",
  "webhook.update",
  "webhook.delete",
  "webhook.test",

  // Compliance
  "compliance.policy_create",
  "compliance.policy_update",
  "compliance.policy_delete",

  // Billing
  "billing.account_create",
  "billing.tier_change",
  "billing.payment",
  "billing.credit_add",
  "billing.credit_deduct",
  "billing.addon_enable",
  "billing.addon_cancel",

  // FinOps planning
  "finops.guardrail.create",
  "finops.guardrail.update",
  "finops.guardrail.override",

  // API key lifecycle
  "apikey.create",
  "apikey.revoke",
  "apikey.use",

  // Enterprise report snapshots
  "report.generate",
  "report.export",

  // Provider connections (superadmin)
  "provider_connection.create",
  "provider_connection.update",
  "provider_connection.delete",
  "provider_connection.import",
  "provider_connection.refresh",

  // Platform jobs (superadmin)
  "platform_job.create",
  "platform_job.update",
  "platform_job.delete",
  "platform_job.run",
  "registry_refresh.trigger",
  "registry_refresh.cancel",

  // Model registry (superadmin)
  "model.create",
  "model.update",
  "model.deprecate",
  "model.demote",
  "model.bulk_promote",
  "model.score_recompute",
  "model.score_boost",

  // System configuration
  "system.config_update",

  // Shared example cache (superadmin)
  "example.generate",
  "example.clear",
  "example.adapt",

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
  resourceType?: string;
  limit: number;
  offset: number;
}
