import { type ClientSession, type Db, type Filter, ObjectId } from "mongodb";
import {
  AUDIT_LOGS_COLLECTION,
  type AuditLogEntry,
  type AuditLogQueryOptions,
  type CreateAuditLogInput,
} from "./audit.schema";

export class AuditLogRepository {
  constructor(private db: Db) {}

  /** With `session`, the entry is part of that transaction. */
  async log(input: CreateAuditLogInput, session?: ClientSession): Promise<AuditLogEntry> {
    const doc = {
      ...input,
      timestamp: new Date(),
    };

    const result = await this.db
      .collection(AUDIT_LOGS_COLLECTION)
      .insertOne(doc, { session });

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
    if (options.resourceType) filter.resourceType = options.resourceType;
    if (options.project) {
      const { id, benchmarkIds } = options.project;
      filter.$or = [
        { resourceId: { $in: [id, id.toString(), ...benchmarkIds, ...benchmarkIds.map(String)] } },
        { "after.projectId": { $in: [id, id.toString()] } },
        { "before.projectId": { $in: [id, id.toString()] } },
        { "after.projectId": { $in: [id, id.toString()] } },
      ];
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

  /**
   * List audit entries for superadmin. Optional filter by organizationId;
   * when omitted, returns entries across all tenants (and system).
   */
  async findForAdmin(options: {
    organizationId?: ObjectId | null;
    from?: Date;
    to?: Date;
    action?: AuditLogEntry["action"];
    actorId?: ObjectId;
    limit: number;
    offset: number;
  }): Promise<{ entries: AuditLogEntry[]; total: number }> {
    const filter: Filter<AuditLogEntry> = {};

    if (options.organizationId !== undefined && options.organizationId !== null) {
      filter.organizationId = options.organizationId;
    }

    if (options.from ?? options.to) {
      filter.timestamp = {};
      if (options.from) filter.timestamp.$gte = options.from;
      if (options.to) filter.timestamp.$lte = options.to;
    }

    if (options.action) filter.action = options.action;
    if (options.actorId) filter["actor.userId"] = options.actorId;

    const [entries, total] = await Promise.all([
      this.db
        .collection<AuditLogEntry>(AUDIT_LOGS_COLLECTION)
        .find(filter)
        .sort({ timestamp: -1 })
        .skip(options.offset)
        .limit(options.limit)
        .toArray(),
      this.db.collection<AuditLogEntry>(AUDIT_LOGS_COLLECTION).countDocuments(filter),
    ]);

    return { entries, total };
  }
}
