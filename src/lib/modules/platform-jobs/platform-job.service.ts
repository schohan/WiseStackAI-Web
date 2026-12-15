import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { RegistryRefreshJobRepository } from "../../features/model-ingestion/workflows/job-management/registry-refresh-job.repository";
import { planRegistryRefresh, RegistryRefreshService } from "../../features/model-ingestion/workflows/job-management/registry-refresh.service";
import {
  RegistryRefreshJobConflictError,
  type RegistryRefreshJobDocument,
} from "../../features/model-ingestion/workflows/job-management/registry-refresh.schema";
import {
  computeNextRunAt,
  formatPlatformJobSchedule,
  parsePlatformJobSchedule,
  schedulesEqual,
} from "./platform-job-schedule";
import { PlatformJobRepository } from "./platform-job.repository";
import {
  PlatformJobConflictError,
  PlatformJobNotFoundError,
  PlatformJobValidationError,
  type PlatformJobDocument,
  type PlatformJobSchedule,
  type PlatformJobType,
} from "./platform-job.schema";

interface AdminContext {
  headers: Headers;
  actorId: ObjectId;
}

export interface PlatformJobView {
  id: string;
  name: string;
  type: PlatformJobType;
  enabled: boolean;
  schedule: PlatformJobSchedule;
  scheduleLabel: string;
  providerConnectionIds: string[];
  nextRunAt: string;
  lastRunAt: string | null;
  lastScheduledAt: string | null;
  lastError: string | null;
  activeRun: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformJobWrite {
  name: string;
  type: PlatformJobType;
  enabled: boolean;
  schedule: PlatformJobSchedule;
  providerConnectionIds: ObjectId[];
}

function requireName(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new PlatformJobValidationError("Name is required");
  }
  const name = value.trim();
  if (name.length > 80) throw new PlatformJobValidationError("Name must be 80 characters or fewer");
  return name;
}

export function parsePlatformJobWrite(body: Record<string, unknown>): PlatformJobWrite {
  const type = body.type;
  if (type !== "registry_refresh") {
    throw new PlatformJobValidationError("Job type must be registry_refresh");
  }
  const rawIds = body.providerConnectionIds;
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw new PlatformJobValidationError("Choose at least one provider source");
  }
  const providerConnectionIds: ObjectId[] = [];
  for (const id of rawIds) {
    if (typeof id !== "string" || !ObjectId.isValid(id)) {
      throw new PlatformJobValidationError("A provider source id is invalid");
    }
    providerConnectionIds.push(new ObjectId(id));
  }
  return {
    name: requireName(body.name),
    type,
    enabled: body.enabled !== false,
    schedule: parsePlatformJobSchedule(body.schedule),
    providerConnectionIds,
  };
}

export class PlatformJobService {
  private repo: PlatformJobRepository;
  private runs: RegistryRefreshJobRepository;
  private auditRepo: AuditLogRepository;

  constructor(private db: Db) {
    this.repo = new PlatformJobRepository(db);
    this.runs = new RegistryRefreshJobRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async list(): Promise<PlatformJobView[]> {
    const jobs = await this.repo.list();
    const activeIds = await this.activeJobIds(jobs.map((job) => job._id));
    return jobs.map((job) => this.toView(job, activeIds.has(job._id.toString())));
  }

  async get(id: string): Promise<PlatformJobView> {
    const job = await this.require(id);
    const activeIds = await this.activeJobIds([job._id]);
    return this.toView(job, activeIds.has(job._id.toString()));
  }

  async create(body: Record<string, unknown>, ctx: AdminContext): Promise<PlatformJobView> {
    const write = parsePlatformJobWrite(body);
    await this.assertSources(write.providerConnectionIds);
    const now = new Date();
    const job = await this.repo.insert({
      name: write.name,
      type: write.type,
      enabled: write.enabled,
      schedule: write.schedule,
      config: { providerConnectionIds: write.providerConnectionIds },
      nextRunAt: computeNextRunAt(write.schedule, now),
      createdBy: ctx.actorId,
      createdAt: now,
      updatedAt: now,
    });
    await this.audit(ctx, "platform_job.create", job._id, null, this.auditSnapshot(job));
    return this.toView(job, false);
  }

  async update(id: string, body: Record<string, unknown>, ctx: AdminContext): Promise<PlatformJobView> {
    const existing = await this.require(id);
    const write = parsePlatformJobWrite(body);
    await this.assertSources(write.providerConnectionIds);
    const now = new Date();
    const scheduleChanged = !schedulesEqual(existing.schedule, write.schedule);
    const next: Partial<PlatformJobDocument> = {
      name: write.name,
      type: write.type,
      enabled: write.enabled,
      schedule: write.schedule,
      config: { providerConnectionIds: write.providerConnectionIds },
      updatedAt: now,
    };
    if (scheduleChanged) next.nextRunAt = computeNextRunAt(write.schedule, now);
    await this.repo.update(existing._id, next);
    const saved = await this.require(id);
    await this.audit(ctx, "platform_job.update", saved._id, this.auditSnapshot(existing), this.auditSnapshot(saved));
    const activeIds = await this.activeJobIds([saved._id]);
    return this.toView(saved, activeIds.has(saved._id.toString()));
  }

  async remove(id: string, ctx: AdminContext): Promise<void> {
    const existing = await this.require(id);
    const active = await this.runs.findActiveForPlatformJob(existing._id);
    if (active) {
      throw new PlatformJobConflictError("This job has a run that is still queued or running");
    }
    await this.repo.delete(existing._id);
    await this.audit(ctx, "platform_job.delete", existing._id, this.auditSnapshot(existing), null);
  }

  async runNow(id: string, ctx: AdminContext): Promise<RegistryRefreshJobDocument> {
    const existing = await this.require(id);
    try {
      const run = await new RegistryRefreshService(this.db).triggerJob(
        {
          providerConnectionIds: existing.config.providerConnectionIds,
          trigger: "manual",
          platformJobId: existing._id,
        },
        ctx,
      );
      const now = new Date();
      await this.repo.update(existing._id, { lastRunAt: now, updatedAt: now }, ["lastError"]);
      await this.audit(ctx, "platform_job.run", existing._id, null, {
        runId: run._id.toString(),
        trigger: "manual",
      });
      return run;
    } catch (err) {
      if (err instanceof RegistryRefreshJobConflictError) {
        throw new PlatformJobConflictError(err.message);
      }
      throw err;
    }
  }

  private async assertSources(providerConnectionIds: ObjectId[]): Promise<void> {
    await planRegistryRefresh(this.db, { providerConnectionIds });
  }

  private async require(id: string): Promise<PlatformJobDocument> {
    if (!ObjectId.isValid(id)) throw new PlatformJobNotFoundError(id);
    const job = await this.repo.findById(new ObjectId(id));
    if (!job) throw new PlatformJobNotFoundError(id);
    return job;
  }

  private async activeJobIds(ids: ObjectId[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const runs = await this.runs.findActivePlatformJobIds(ids);
    return new Set(runs.map((id) => id.toString()));
  }

  private toView(job: PlatformJobDocument, activeRun: boolean): PlatformJobView {
    return {
      id: job._id.toString(),
      name: job.name,
      type: job.type,
      enabled: job.enabled,
      schedule: job.schedule,
      scheduleLabel: formatPlatformJobSchedule(job.schedule),
      providerConnectionIds: job.config.providerConnectionIds.map((id) => id.toString()),
      nextRunAt: job.nextRunAt.toISOString(),
      lastRunAt: job.lastRunAt?.toISOString() ?? null,
      lastScheduledAt: job.lastScheduledAt?.toISOString() ?? null,
      lastError: job.lastError ?? null,
      activeRun,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    };
  }

  private auditSnapshot(job: PlatformJobDocument): Record<string, unknown> {
    return {
      name: job.name,
      type: job.type,
      enabled: job.enabled,
      schedule: job.schedule,
      providerConnectionIds: job.config.providerConnectionIds.map((id) => id.toString()),
      nextRunAt: job.nextRunAt.toISOString(),
    };
  }

  private async audit(
    ctx: AdminContext,
    action: "platform_job.create" | "platform_job.update" | "platform_job.delete" | "platform_job.run",
    resourceId: ObjectId,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
  ): Promise<void> {
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action,
        resourceType: "platform_job",
        resourceId,
        before,
        after,
        headers: ctx.headers,
      }),
    );
  }
}
