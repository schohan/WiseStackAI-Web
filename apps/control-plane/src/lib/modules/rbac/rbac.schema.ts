import type { ObjectId } from "mongodb";

// ── Document interfaces ─────────────────────────────────────────────

export interface PermissionDocument {
  _id: ObjectId;
  key: string;
  description: string;
  createdAt: Date;
}

export interface RoleDocument {
  _id: ObjectId;
  name: string;
  scope: "system" | "organization" | "team";
  description: string;
  isSystem: boolean;
  createdAt: Date;
}

export interface RolePermissionDocument {
  _id: ObjectId;
  roleId: ObjectId;
  permissionId: ObjectId;
}

// ── Permission keys ─────────────────────────────────────────────────

export const PERMISSION_KEYS = [
  "org.create",
  "org.manage",
  "org.delete",
  "org.view",
  "team.create",
  "team.manage",
  "team.delete",
  "team.view",
  "member.invite",
  "member.remove",
  "member.manage",
  "project.create",
  "project.read",
  "project.update",
  "project.delete",
  "preset.create",
  "preset.read",
  "preset.update",
  "preset.delete",
  "collection.create",
  "collection.read",
  "collection.update",
  "collection.delete",
  "dataset.create",
  "dataset.read",
  "dataset.update",
  "dataset.delete",
  "benchmark.run",
  "benchmark.read",
  "benchmark.export",
  "benchmark.approve",
  "quickCompare.run",
  "quickCompare.read",
  "model.browse",
  "model.manage",
  "compliance.configure",
  "compliance.view",
  "billing.manage",
  "billing.view",
  "audit.read",
  "audit.export",
  "system.configure",
  "drift.configure",
  "drift.view",
  "report.generate",
  "report.export",
  "apikey.create",
  "apikey.revoke",
  "webhook.view",
  "webhook.manage",
  "prompt.read",
  "prompt.create",
  "prompt.update",
  "prompt.delete",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

// ── Permission seed data ────────────────────────────────────────────

export const PERMISSION_DEFINITIONS: ReadonlyArray<{
  key: PermissionKey;
  description: string;
}> = [
  { key: "org.create", description: "Create a new organization" },
  { key: "org.manage", description: "Manage organization settings" },
  { key: "org.delete", description: "Delete an organization" },
  { key: "org.view", description: "View organization details" },
  { key: "team.create", description: "Create a team within an organization" },
  { key: "team.manage", description: "Manage team settings and members" },
  { key: "team.delete", description: "Delete a team" },
  { key: "team.view", description: "View team details and membership" },
  { key: "member.invite", description: "Invite users to an organization or team" },
  { key: "member.remove", description: "Remove members from an organization or team" },
  { key: "member.manage", description: "Manage member roles and permissions" },
  { key: "project.create", description: "Create a project within a team" },
  { key: "project.read", description: "View project details and contents" },
  { key: "project.update", description: "Update project settings" },
  { key: "project.delete", description: "Delete a project" },
  { key: "preset.create", description: "Create scenario workspaces" },
  { key: "preset.read", description: "View scenario workspaces" },
  { key: "preset.update", description: "Update scenario workspaces" },
  { key: "preset.delete", description: "Delete scenario workspaces" },
  { key: "collection.create", description: "Create model collections" },
  { key: "collection.read", description: "View model collections" },
  { key: "collection.update", description: "Update model collections" },
  { key: "collection.delete", description: "Delete model collections" },
  { key: "dataset.create", description: "Upload golden datasets" },
  { key: "dataset.read", description: "View golden datasets" },
  { key: "dataset.update", description: "Update golden datasets" },
  { key: "dataset.delete", description: "Delete golden datasets" },
  { key: "benchmark.run", description: "Run model benchmarks, propose model decisions, and comment on them" },
  { key: "benchmark.read", description: "View benchmark results, decisions, and their comments" },
  { key: "benchmark.export", description: "Export benchmark data and decision briefs" },
  { key: "benchmark.approve", description: "Approve, reject or request changes to proposed model decisions, and comment on them" },
  { key: "quickCompare.run", description: "Run Quick Compare against top-ranked models" },
  { key: "quickCompare.read", description: "View Quick Compare previews and results" },
  { key: "model.browse", description: "Browse the global model registry" },
  { key: "model.manage", description: "Manage the global model registry" },
  { key: "compliance.configure", description: "Configure compliance policies" },
  { key: "compliance.view", description: "View compliance status and policies" },
  { key: "billing.manage", description: "Manage billing and subscriptions" },
  { key: "billing.view", description: "View billing and usage information" },
  { key: "audit.read", description: "View audit logs" },
  { key: "audit.export", description: "Export audit log data" },
  { key: "system.configure", description: "Configure platform-wide system settings" },
  { key: "drift.configure", description: "Configure drift monitoring rules" },
  { key: "drift.view", description: "View drift alerts and monitoring data" },
  { key: "report.generate", description: "Generate reports" },
  { key: "report.export", description: "Export reports" },
  { key: "apikey.create", description: "Create API keys" },
  { key: "apikey.revoke", description: "Revoke API keys" },
  { key: "webhook.view", description: "View webhook configuration and deliveries" },
  { key: "webhook.manage", description: "Manage and test webhooks" },
  { key: "prompt.read", description: "List and open prompts they are allowed to see" },
  { key: "prompt.create", description: "Create prompts and duplicate shared prompts" },
  { key: "prompt.update", description: "Edit own prompts; org admins may edit any prompt" },
  { key: "prompt.delete", description: "Delete own prompts; org admins may delete any prompt" },
];

// ── Role definitions ────────────────────────────────────────────────

export type RoleName =
  | "superadmin"
  | "org_admin"
  | "org_member"
  | "team_admin"
  | "team_member"
  | "viewer";

export interface RoleDefinition {
  name: RoleName;
  scope: "system" | "organization" | "team";
  description: string;
  permissions: readonly PermissionKey[];
}

export const ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    name: "superadmin",
    scope: "system",
    description: "Full platform access — manages all organizations, users, and system configuration",
    permissions: PERMISSION_KEYS,
  },
  {
    name: "org_admin",
    scope: "organization",
    description: "Manages organization users, teams, billing, and API keys",
    permissions: [
      "org.manage",
      "team.create",
      "team.view",
      "team.manage",
      "team.delete",
      "member.invite",
      "member.remove",
      "member.manage",
      "billing.manage",
      "billing.view",
      "preset.create",
      "preset.read",
      "preset.update",
      "preset.delete",
      "collection.create",
      "collection.read",
      "collection.update",
      "collection.delete",
      "dataset.create",
      "dataset.read",
      "dataset.update",
      "dataset.delete",
      "benchmark.run",
      "benchmark.read",
      "benchmark.export",
      "benchmark.approve",
      "quickCompare.run",
      "quickCompare.read",
      "compliance.configure",
      "compliance.view",
      "audit.read",
      "audit.export",
      "drift.configure",
      "drift.view",
      "apikey.create",
      "apikey.revoke",
      "webhook.view",
      "webhook.manage",
      "report.generate",
      "report.export",
      "prompt.read",
      "prompt.create",
      "prompt.update",
      "prompt.delete",
    ],
  },
  {
    name: "org_member",
    scope: "organization",
    description: "Browses model registry, views teams, creates teams and projects",
    permissions: [
      "team.create",
      "team.view",
      "project.create",
      "project.read",
      "preset.create",
      "preset.read",
      "preset.update",
      "collection.create",
      "collection.read",
      "collection.update",
      "dataset.create",
      "dataset.read",
      "benchmark.run",
      "benchmark.read",
      "benchmark.export",
      "quickCompare.run",
      "quickCompare.read",
      "model.browse",
      "compliance.view",
      "audit.read",
      "report.generate",
      "report.export",
      "drift.view",
    ],
  },
  {
    name: "team_admin",
    scope: "team",
    description: "Manages team projects, workspaces, datasets, and runs benchmarks",
    permissions: [
      "project.create",
      "project.update",
      "project.delete",
      "member.invite",
      "preset.create",
      "preset.read",
      "preset.update",
      "collection.create",
      "collection.read",
      "collection.update",
      "collection.delete",
      "dataset.create",
      "dataset.read",
      "dataset.update",
      "dataset.delete",
      "benchmark.run",
      "benchmark.read",
      "benchmark.export",
      "benchmark.approve",
      "quickCompare.run",
      "quickCompare.read",
      "drift.view",
      "prompt.read",
      "prompt.create",
      "prompt.update",
      "prompt.delete",
    ],
  },
  {
    name: "team_member",
    scope: "team",
    description: "Creates and runs benchmarks within a team",
    permissions: [
      "project.create",
      "project.read",
      "project.update",
      "preset.create",
      "preset.read",
      "preset.update",
      "collection.create",
      "collection.read",
      "collection.update",
      "dataset.create",
      "dataset.read",
      "benchmark.run",
      "benchmark.read",
      "benchmark.export",
      "quickCompare.run",
      "quickCompare.read",
      "drift.view",
      "prompt.read",
      "prompt.create",
      "prompt.update",
      "prompt.delete",
    ],
  },
  {
    name: "viewer",
    scope: "organization",
    description: "Read-only access to dashboards, reports, and audit logs",
    permissions: [
      "project.read",
      "preset.read",
      "collection.read",
      "dataset.read",
      "benchmark.read",
      "quickCompare.read",
      "compliance.view",
      "billing.view",
      "audit.read",
      "drift.view",
      "report.export",
      "prompt.read",
    ],
  },
];
