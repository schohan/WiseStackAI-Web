import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { ProviderConnectionRepository } from "../source-management/provider-connection.repository";
import type { ProviderConnectionDocument } from "../source-management/provider-connection.schema";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import {
  refreshKeyMissing,
  refreshKeyMissingMessage,
  sortRefreshConnections,
  sourcesForConnections,
} from "./registry-refresh-targets";
import {
  cancelRegistryRefreshInProcess,
  executeRegistryRefreshJob,
} from "./registry-refresh.worker";
import {
  RegistryRefreshJobConflictError,
  RegistryRefreshJobNotFoundError,
  RegistryRefreshValidationError,
  type RegistryRefreshJobDocument,
  type RegistryRefreshSource,
  type TriggerRegistryRefreshInput,
} from "./registry-refresh.schema";

interface AdminContext {
  headers: Headers;
  actorId: ObjectId;
}

const KNOWN_SOURCES: RegistryRefreshSource[] = [
  "openrouter",
  "artificial-analysis",
  "openai-compatible",
  "anthropic",
];

function isKnownSource(value: string): value is RegistryRefreshSource {
  return (KNOWN_SOURCES as string[]).includes(value);
}

export async function planRegistryRefresh(
  db: Db,
  input: TriggerRegistryRefreshInput,
): Promise<ProviderConnectionDocument[]> {
  const repo = new ProviderConnectionRepository(db);
  const active = await repo.listActive();
  let selected: ProviderConnectionDocument[];

  if (input.providerConnectionId) {
    const doc = await repo.findById(input.providerConnectionId);
    if (!doc) throw new RegistryRefreshValidationError("Provider source not found");
    if (doc.status !== "active") {
      throw new RegistryRefreshValidationError(`Activate ${doc.name} before refreshing it`);
    }
    selected = [doc];
  } else if (input.providerConnectionIds?.length) {
    selected = [];
    for (const id of input.providerConnectionIds) {
      const doc = await repo.findById(id);
      if (!doc) {
        throw new RegistryRefreshValidationError(`Provider source not found: ${id.toString()}`);
      }
      if (doc.status !== "active") {
        throw new RegistryRefreshValidationError(`Activate ${doc.name} before refreshing it`);
      }
      selected.push(doc);
    }
  } else if (input.allSources) {
    selected = active;
  } else if (input.sources?.length) {
    const unknown = input.sources.filter((source) => !isKnownSource(source));
    if (unknown.length) {
      throw new RegistryRefreshValidationError(`Unknown provider source: ${unknown.join(", ")}`);
    }
    const wanted = new Set(input.sources);
    selected = active.filter((connection) => wanted.has(connection.adapter));
    const missingAdapters = input.sources.filter(
      (source) => !selected.some((connection) => connection.adapter === source),
    );
    if (missingAdapters.length) {
      throw new RegistryRefreshValidationError(
        `No active provider source for ${missingAdapters.join(", ")}. Add it and store its API key first.`,
      );
    }
  } else {
    throw new RegistryRefreshValidationError("Choose at least one provider source to refresh");
  }

  if (selected.length === 0) {
    throw new RegistryRefreshValidationError("Add a provider source before refreshing");
  }

  const ordered = sortRefreshConnections(selected);
  const missingKeys = ordered.filter(refreshKeyMissing);
  if (missingKeys.length) {
    throw new RegistryRefreshValidationError(missingKeys.map(refreshKeyMissingMessage).join(" "));
  }
  return ordered;
}

export class RegistryRefreshService {
  private jobRepo: RegistryRefreshJobRepository;
  private auditRepo: AuditLogRepository;

  constructor(private db: Db) {
    this.jobRepo = new RegistryRefreshJobRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async triggerJob(
    input: TriggerRegistryRefreshInput,
    ctx: AdminContext,
  ): Promise<RegistryRefreshJobDocument> {
    const active = await this.jobRepo.findActiveJob();
    if (active) {
      throw new RegistryRefreshJobConflictError(
        `A registry refresh job is already ${active.status} (${active._id.toString()})`,
      );
    }

    const connections = await planRegistryRefresh(this.db, input);
    const sources = sourcesForConnections(connections);
    const job = await this.jobRepo.insertQueued({
      createdBy: ctx.actorId,
      sources,
      sourceNames: connections.map((connection) => connection.name),
      trigger: input.trigger ?? "manual",
      providerConnectionId: connections.length === 1 ? connections[0]?._id : input.providerConnectionId,
      providerConnectionIds: connections.map((connection) => connection._id),
      platformJobId: input.platformJobId,
    });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "registry_refresh.trigger",
        resourceType: "registry_refresh_job",
        resourceId: job._id,
        after: {
          jobId: job._id.toString(),
          sources: job.sources,
          sourceNames: job.sourceNames ?? [],
          trigger: job.trigger,
        },
        headers: ctx.headers,
      }),
    );

    void executeRegistryRefreshJob(this.db, job._id).catch((err) => {
      console.error("[registry-refresh] background job failed:", err);
    });

    return job;
  }

  async cancelJob(jobId: string, ctx: AdminContext): Promise<{ cancelled: boolean }> {
    if (!ObjectId.isValid(jobId)) {
      throw new RegistryRefreshJobNotFoundError(jobId);
    }

    const oid = new ObjectId(jobId);
    const job = await this.jobRepo.findById(oid);
    if (!job) throw new RegistryRefreshJobNotFoundError(jobId);

    if (!["queued", "running"].includes(job.status)) {
      return { cancelled: false };
    }

    const inProcess = cancelRegistryRefreshInProcess(jobId);
    if (!inProcess && job.status === "queued") {
      await this.jobRepo.markCancelled(oid, job.stats);
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "registry_refresh.cancel",
        resourceType: "registry_refresh_job",
        resourceId: oid,
        after: { jobId, inProcess },
        headers: ctx.headers,
      }),
    );

    return { cancelled: inProcess || job.status === "queued" };
  }

  async getJob(jobId: string): Promise<RegistryRefreshJobDocument | null> {
    if (!ObjectId.isValid(jobId)) return null;
    return this.jobRepo.findById(new ObjectId(jobId));
  }

  async listJobs(options: {
    limit: number;
    offset: number;
    status?: string;
  }): Promise<{ jobs: RegistryRefreshJobDocument[]; total: number }> {
    return this.jobRepo.list({
      limit: options.limit,
      offset: options.offset,
      status: options.status as RegistryRefreshJobDocument["status"] | undefined,
    });
  }
}
