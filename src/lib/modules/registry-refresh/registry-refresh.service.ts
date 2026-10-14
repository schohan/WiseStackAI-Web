import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { resolveStoredOrEnvApiKey } from "../provider-connections/resolve-credentials";
import { createAuditEntry } from "../audit/audit.helper";
import { RegistryRefreshJobRepository } from "./registry-refresh-job.repository";
import {
  cancelRegistryRefreshInProcess,
  executeRegistryRefreshJob,
} from "./registry-refresh.worker";
import {
  RegistryRefreshJobConflictError,
  RegistryRefreshJobNotFoundError,
  type RegistryRefreshJobDocument,
  type RegistryRefreshSource,
  type TriggerRegistryRefreshInput,
} from "./registry-refresh.schema";

interface AdminContext {
  headers: Headers;
  actorId: ObjectId;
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

    const artificialAnalysisKey = input.sources?.length
      ? undefined
      : await resolveStoredOrEnvApiKey(this.db, "artificial-analysis");
    const sources: RegistryRefreshSource[] = input.sources?.length
      ? input.sources
      : artificialAnalysisKey
        ? ["openrouter", "artificial-analysis"]
        : ["openrouter"];

    const job = await this.jobRepo.insertQueued({
      createdBy: ctx.actorId,
      sources,
      trigger: input.trigger ?? "manual",
      providerConnectionId: input.providerConnectionId,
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
