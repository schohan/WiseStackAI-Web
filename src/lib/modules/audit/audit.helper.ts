import { randomUUID } from "node:crypto";
import type { ObjectId } from "mongodb";
import type {
  AuditAction,
  AuditActorType,
  CreateAuditLogInput,
} from "./audit.schema";

interface CreateAuditEntryParams {
  organizationId: ObjectId | null;
  actor: {
    userId: ObjectId | null;
    type: AuditActorType;
  };
  action: AuditAction;
  resourceType: string;
  resourceId: ObjectId | string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  headers: Headers;
  correlationId?: string;
}

function extractIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return headers.get("x-real-ip") ?? "unknown";
}

export function createAuditEntry(
  params: CreateAuditEntryParams,
): CreateAuditLogInput {
  return {
    organizationId: params.organizationId,
    actor: params.actor,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    before: params.before ?? null,
    after: params.after ?? null,
    metadata: {
      ip: extractIp(params.headers),
      userAgent: params.headers.get("user-agent") ?? "unknown",
      correlationId: params.correlationId ?? randomUUID(),
    },
  };
}
