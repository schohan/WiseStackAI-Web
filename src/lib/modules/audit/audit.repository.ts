import { type Db, type Filter, ObjectId } from "mongodb";
import {
  AUDIT_LOGS_COLLECTION,
  type AuditLogEntry,
  type AuditLogQueryOptions,
  type CreateAuditLogInput,
} from "./audit.schema";

export class AuditLogRepository {
  constructor(private db: Db) {}

  async log(input: CreateAuditLogInput): Promise<AuditLogEntry> {
    const doc = {
      ...input,
      timestamp: new Date(),
    };

    const result = await this.db
      .collection(AUDIT_LOGS_COLLECTION)
      .insertOne(doc);

    return { _id: result.insertedId, ...doc } as AuditLogEntry;
  }

  async findByOrg(
    orgId: ObjectId,
    options: AuditLogQueryOptions,
  ): Promise<AuditLogEntry[]> {
    const filter: Filter<AuditLogEntry> = { organizationId: orgId };

    if (options.from ?? options.to) {
      filter.timestamp = {};
      if (options.from) {
        filter.timestamp.$gte = options.from;
      }
      if (options.to) {
        filter.timestamp.$lte = options.to;
      }
    }

    if (options.action) {
      filter.action = options.action;
    }

    if (options.actorId) {
      filter["actor.userId"] = options.actorId;
    }

    return this.db
      .collection<AuditLogEntry>(AUDIT_LOGS_COLLECTION)
      .find(filter)
      .sort({ timestamp: -1 })
      .skip(options.offset)
      .limit(options.limit)
      .toArray();
  }

  async findByResource(
    orgId: ObjectId,
    resourceType: string,
    resourceId: ObjectId | string,
  ): Promise<AuditLogEntry[]> {
    return this.db
      .collection<AuditLogEntry>(AUDIT_LOGS_COLLECTION)
      .find({
        organizationId: orgId,
        resourceType,
        resourceId,
      })
      .sort({ timestamp: -1 })
      .toArray();
  }
}
