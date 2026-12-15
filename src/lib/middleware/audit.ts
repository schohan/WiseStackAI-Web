import type { Db } from "mongodb";
import { AuditLogRepository } from "../modules/audit/audit.repository";
import type {
  CreateAuditLogInput,
  AuditLogEntry,
} from "../modules/audit/audit.schema";

export async function logAudit(
  db: Db,
  entry: CreateAuditLogInput,
): Promise<AuditLogEntry> {
  const repo = new AuditLogRepository(db);
  return repo.log(entry);
}
