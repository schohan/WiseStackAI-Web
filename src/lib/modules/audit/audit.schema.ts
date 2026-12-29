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
  "project.prompt_pin",
  "project.owner_transfer",
  "invite.resend",
  "audit.export",
  "audit.legal_hold",
  "audit.purge",
  "invite.revoke",

  // Model collection CRUD
  "collection.create",
  "collection.update",
  "collection.delete",

  // Dataset CRUD
  "dataset.create",
  "dataset.create.from_sample",
  "dataset.update",
  "dataset.delete",
  "dataset.pii_mask",
  "dataset.pii_exclude",
  "dataset.pii_acknowledge",
  "org.pii_policy_update",
  "org.model_access_update",
  "org.run_limits_update",
  "org.pass_mark_update",
  "project.pass_mark_update",

  // Benchmark
  "benchmark.create",
  "benchmark.run",
  "benchmark.complete",
  "benchmark.failed",
  "benchmark.cancel",
  "benchmark.update",
  "benchmark.run.create",
  "benchmark.recommendation.accept",
  "benchmark.recommendation.submit",
  "benchmark.recommendation.approve",
  "benchmark.recommendation.reject",
  "benchmark.recommendation.request_changes",
  "benchmark.recommendation.resubmit",
  "benchmark.recommendation.withdraw",
  "benchmark.approval.supersede",
  "decision.approval_settings_update",
  "decision.comment",
  "decision.brief_export",
  "benchmark.share",
  "benchmark.export",
  "benchmark.archive",
  "benchmark.restore",
  "benchmark.delete",
  "benchmark.discard",
  "benchmark.governance.configure",
  "benchmark.schedule",

  // Model trials
  "quickCompare.create",
  "quickCompare.cancel",
  "quickCompare.winner",
  "quickCompare.judgment",
  "quickcompare.create",
  "quickcompare.cancel",
  "quickcompare.winner",
  "quickcompare.finalist",
  "quickcompare.must_haves",
  "quickcompare.judgment",
  "quickcompare.archive",
  "quickcompare.restore",
  "quickcompare.delete",
  "quickcompare.rerun",
  "quickcompare.failed",
  "quickprompt.create",

  // Golden synthesis
  "dataset.synthesis.started",
  "dataset.synthesis.committed",
  "dataset.synthesis.cancelled",
  "dataset.synthesis.failed",
  "dataset.document.uploaded",
  "dataset.file.uploaded",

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
  "drift.prompt_watch.enable",
  "drift.prompt_watch.disable",
  "drift.prompt_watch.accept",
  "drift.prompt_watch.dismiss_model",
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
  "billing.refund",
  "billing.credit_add",
  "billing.credit_deduct",
  "billing.credit_adjust",
  "billing.auto_top_off_update",
  "billing.credit_limit_update",
  "billing.credit_request",
  "billing.credit_request_decide",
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
  "provider.update",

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
  /** Entries about a project: the project itself, its benchmarks, or payloads naming it. */
  project?: { id: ObjectId; benchmarkIds: ObjectId[] };
  limit: number;
  offset: number;
}
