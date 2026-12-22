import { type Db, ObjectId } from "mongodb";
import {
  COST_METHODOLOGY_VERSION,
  WORKLOAD_PROFILES_COLLECTION,
  type PricingSnapshot,
  type UpsertWorkloadProfileInput,
  type WorkloadProfileDocument,
} from "./cost-projection.schema";

export class WorkloadProfileRepository {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async findByScope(input: {
    scope: WorkloadProfileDocument["scope"];
    teamId?: ObjectId;
    projectId?: ObjectId;
  }): Promise<WorkloadProfileDocument | null> {
    return this.db
      .collection<WorkloadProfileDocument>(WORKLOAD_PROFILES_COLLECTION)
      .findOne(this.scopeFilter(input));
  }

  async findEffective(input: {
    teamId?: ObjectId;
    projectId?: ObjectId;
  }): Promise<WorkloadProfileDocument | null> {
    if (input.projectId) {
      const project = await this.findByScope({
        scope: "project",
        projectId: input.projectId,
      });
      if (project) return project;
    }
    if (input.teamId) {
      const team = await this.findByScope({
        scope: "team",
        teamId: input.teamId,
      });
      if (team) return team;
    }
    return this.findByScope({ scope: "organization" });
  }

  async upsert(
    input: UpsertWorkloadProfileInput,
    actorId: ObjectId,
  ): Promise<WorkloadProfileDocument> {
    const now = new Date();
    const filter = this.scopeFilter({
      scope: input.scope,
      teamId: input.teamId ? new ObjectId(input.teamId) : undefined,
      projectId: input.projectId
        ? new ObjectId(input.projectId)
        : undefined,
    });
    const set = {
      name: input.name,
      scenarios: input.scenarios,
      ...(input.sources ? { sources: input.sources } : {}),
      currency: input.currency ?? "USD",
      assumptions: input.assumptions ?? [],
      methodologyVersion: COST_METHODOLOGY_VERSION,
      updatedBy: actorId,
      updatedAt: now,
    };
    const setOnInsert = {
      organizationId: this.orgId,
      scope: input.scope,
      ...(input.teamId ? { teamId: new ObjectId(input.teamId) } : {}),
      ...(input.projectId
        ? { projectId: new ObjectId(input.projectId) }
        : {}),
      pricingSnapshots: [] as PricingSnapshot[],
      createdBy: actorId,
      createdAt: now,
    };

    return (await this.db
      .collection<WorkloadProfileDocument>(WORKLOAD_PROFILES_COLLECTION)
      .findOneAndUpdate(
        filter,
        // New numbers without sources must not keep the old labels.
        { $set: set, $setOnInsert: setOnInsert, ...(input.sources ? {} : { $unset: { sources: "" as const } }) },
        { upsert: true, returnDocument: "after" },
      ))!;
  }

  async addPricingSnapshot(
    id: ObjectId,
    snapshot: PricingSnapshot,
  ): Promise<void> {
    await this.db
      .collection<WorkloadProfileDocument>(WORKLOAD_PROFILES_COLLECTION)
      .updateOne(
        { _id: id, organizationId: this.orgId },
        {
          $push: { pricingSnapshots: snapshot },
          $set: { updatedAt: new Date() },
        },
      );
  }

  private scopeFilter(input: {
    scope: WorkloadProfileDocument["scope"];
    teamId?: ObjectId;
    projectId?: ObjectId;
  }): Record<string, unknown> {
    const filter: Record<string, unknown> = {
      organizationId: this.orgId,
      scope: input.scope,
    };
    if (input.scope === "team") filter.teamId = input.teamId;
    if (input.scope === "project") filter.projectId = input.projectId;
    return filter;
  }
}
