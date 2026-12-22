import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { PROJECTS_COLLECTION } from "../../../../modules/projects/project.schema";
import {
  COST_GUARDRAIL_OVERRIDES_COLLECTION,
  COST_GUARDRAIL_POLICIES_COLLECTION,
  type CostGuardrailOverrideDocument,
  type CostGuardrailPolicyDocument,
  type CostGuardrailWarning,
  CostGuardrailValidationError,
  CostGuardrailWarningError,
  type UpsertCostGuardrailPolicyInput,
} from "./cost-guardrail.schema";
import { costGuardrailsEnabled, requireCostGuardrails } from "./finops-access";
import { WorkloadProfileService } from "./workload-profile.service";

interface GuardrailContext {
  headers: Headers;
  actorId: ObjectId;
}

export function evaluateCostGuardrail(
  policy: Pick<
    CostGuardrailPolicyDocument,
    "maxProjectedMonthlyUsd" | "maxCostPerRequestUsd"
  >,
  costs: {
    projectedMonthlyCostUsd?: number | null;
    projectedCostPerRequestUsd?: number | null;
  },
): CostGuardrailWarning[] {
  const warnings: CostGuardrailWarning[] = [];
  if (
    policy.maxProjectedMonthlyUsd != null &&
    (costs.projectedMonthlyCostUsd == null ||
      costs.projectedMonthlyCostUsd > policy.maxProjectedMonthlyUsd)
  ) {
    warnings.push({
      metric: "projected_monthly",
      actualUsd: costs.projectedMonthlyCostUsd ?? null,
      limitUsd: policy.maxProjectedMonthlyUsd,
      message:
        costs.projectedMonthlyCostUsd == null
          ? "Monthly projection is unavailable for this selection."
          : "Projected monthly cost exceeds the effective guardrail.",
    });
  }
  if (
    policy.maxCostPerRequestUsd != null &&
    (costs.projectedCostPerRequestUsd == null ||
      costs.projectedCostPerRequestUsd > policy.maxCostPerRequestUsd)
  ) {
    warnings.push({
      metric: "cost_per_request",
      actualUsd: costs.projectedCostPerRequestUsd ?? null,
      limitUsd: policy.maxCostPerRequestUsd,
      message:
        costs.projectedCostPerRequestUsd == null
          ? "Per-request projection is unavailable for this selection."
          : "Projected per-request cost exceeds the effective guardrail.",
    });
  }
  return warnings;
}

export class CostGuardrailService {
  private policies;
  private overrides;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.policies = db.collection<CostGuardrailPolicyDocument>(
      COST_GUARDRAIL_POLICIES_COLLECTION,
    );
    this.overrides = db.collection<CostGuardrailOverrideDocument>(
      COST_GUARDRAIL_OVERRIDES_COLLECTION,
    );
    this.auditRepo = new AuditLogRepository(db);
  }

  async list(): Promise<CostGuardrailPolicyDocument[]> {
    await requireCostGuardrails(this.db, this.orgId);
    return this.policies
      .find({ organizationId: this.orgId })
      .sort({ scope: 1, updatedAt: -1 })
      .toArray();
  }

  async listOverrides(limit = 50): Promise<CostGuardrailOverrideDocument[]> {
    await requireCostGuardrails(this.db, this.orgId);
    return this.overrides
      .find({ organizationId: this.orgId })
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(limit, 1), 100))
      .toArray();
  }

  async getEffective(input: {
    teamId?: string;
    projectId?: string;
  }): Promise<CostGuardrailPolicyDocument | null> {
    if (!(await costGuardrailsEnabled(this.db, this.orgId))) return null;
    const context = await this.resolveContext(input, false);
    const candidates: Record<string, unknown>[] = [];
    if (context.projectId) {
      candidates.push({
        organizationId: this.orgId,
        scope: "project",
        projectId: context.projectId,
      });
    }
    if (context.teamId) {
      candidates.push({
        organizationId: this.orgId,
        scope: "team",
        teamId: context.teamId,
      });
    }
    candidates.push({ organizationId: this.orgId, scope: "organization" });
    for (const query of candidates) {
      const policy = await this.policies.findOne(query);
      if (policy) return policy;
    }
    return null;
  }

  async upsert(
    input: UpsertCostGuardrailPolicyInput,
    ctx: GuardrailContext,
  ): Promise<CostGuardrailPolicyDocument> {
    await requireCostGuardrails(this.db, this.orgId);
    this.validate(input);
    const context = await this.resolveContext(input, true);
    const now = new Date();
    const scopeQuery =
      input.scope === "organization"
        ? { organizationId: this.orgId, scope: input.scope }
        : input.scope === "team"
          ? {
              organizationId: this.orgId,
              scope: input.scope,
              teamId: context.teamId,
            }
          : {
              organizationId: this.orgId,
              scope: input.scope,
              projectId: context.projectId,
            };
    const before = await this.policies.findOne(scopeQuery);
    const updated = await this.policies.findOneAndUpdate(
      scopeQuery,
      {
        $set: {
          organizationId: this.orgId,
          scope: input.scope,
          ...(context.teamId ? { teamId: context.teamId } : {}),
          ...(context.projectId ? { projectId: context.projectId } : {}),
          ...(input.maxProjectedMonthlyUsd == null
            ? {}
            : { maxProjectedMonthlyUsd: input.maxProjectedMonthlyUsd }),
          ...(input.maxCostPerRequestUsd == null
            ? {}
            : { maxCostPerRequestUsd: input.maxCostPerRequestUsd }),
          updatedBy: ctx.actorId,
          updatedAt: now,
        },
        $setOnInsert: { createdBy: ctx.actorId, createdAt: now },
        $unset: {
          ...(input.maxProjectedMonthlyUsd == null
            ? { maxProjectedMonthlyUsd: "" }
            : {}),
          ...(input.maxCostPerRequestUsd == null
            ? { maxCostPerRequestUsd: "" }
            : {}),
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!updated) throw new Error("Failed to persist cost guardrail");
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: before
          ? "finops.guardrail.update"
          : "finops.guardrail.create",
        resourceType: "costGuardrailPolicy",
        resourceId: updated._id,
        before: before as unknown as Record<string, unknown> | null,
        after: updated as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
    return updated;
  }

  async enforceSelection(input: {
    teamId?: string;
    projectId?: string;
    selectionType: "recommendation" | "approval";
    resourceId: ObjectId;
    modelId: string;
    costs: {
      projectedMonthlyCostUsd?: number | null;
      projectedCostPerRequestUsd?: number | null;
    };
    overrideReason?: string;
    ctx: GuardrailContext;
  }): Promise<CostGuardrailWarning[]> {
    if (!(await costGuardrailsEnabled(this.db, this.orgId))) return [];
    const policy = await this.getEffective(input);
    if (!policy) return [];
    // The costs passed in were worked out when the run finished; the plan may be newer, or didn't exist then.
    const current = await new WorkloadProfileService(this.db, this.orgId).projectModel(input);
    const warnings = evaluateCostGuardrail(policy, current ?? input.costs);
    if (warnings.length === 0) return [];
    const reason = input.overrideReason?.trim();
    if (!reason) {
      throw new CostGuardrailWarningError(warnings, policy._id.toString());
    }
    const now = new Date();
    const record: Omit<CostGuardrailOverrideDocument, "_id"> = {
      organizationId: this.orgId,
      policyId: policy._id,
      ...(input.teamId && ObjectId.isValid(input.teamId)
        ? { teamId: new ObjectId(input.teamId) }
        : {}),
      ...(input.projectId && ObjectId.isValid(input.projectId)
        ? { projectId: new ObjectId(input.projectId) }
        : {}),
      selectionType: input.selectionType,
      resourceId: input.resourceId,
      modelId: input.modelId,
      warnings,
      reason,
      actorId: input.ctx.actorId,
      createdAt: now,
    };
    const result = await this.overrides.insertOne(
      record as CostGuardrailOverrideDocument,
    );
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: input.ctx.actorId, type: "user" },
        action: "finops.guardrail.override",
        resourceType: "costGuardrailOverride",
        resourceId: result.insertedId,
        after: {
          ...record,
          policyId: policy._id.toString(),
          resourceId: input.resourceId.toString(),
        },
        headers: input.ctx.headers,
      }),
    );
    return warnings;
  }

  private validate(input: UpsertCostGuardrailPolicyInput): void {
    if (!["organization", "team", "project"].includes(input.scope)) {
      throw new CostGuardrailValidationError("scope is invalid");
    }
    for (const [name, value] of [
      ["maxProjectedMonthlyUsd", input.maxProjectedMonthlyUsd],
      ["maxCostPerRequestUsd", input.maxCostPerRequestUsd],
    ] as const) {
      if (value != null && (!Number.isFinite(value) || value < 0)) {
        throw new CostGuardrailValidationError(
          `${name} must be a non-negative number`,
        );
      }
    }
    if (input.scope === "team" && !input.teamId) {
      throw new CostGuardrailValidationError("teamId is required for team scope");
    }
    if (input.scope === "project" && !input.projectId) {
      throw new CostGuardrailValidationError(
        "projectId is required for project scope",
      );
    }
    if (
      input.scope === "organization" &&
      (input.teamId || input.projectId)
    ) {
      throw new CostGuardrailValidationError(
        "Organization guardrails cannot specify teamId or projectId",
      );
    }
    if (input.scope === "team" && input.projectId) {
      throw new CostGuardrailValidationError(
        "Team guardrails cannot specify projectId",
      );
    }
  }

  private async resolveContext(
    input: { teamId?: string; projectId?: string },
    validateReferences: boolean,
  ): Promise<{ teamId?: ObjectId; projectId?: ObjectId }> {
    const teamId = parseId(input.teamId, "teamId");
    const projectId = parseId(input.projectId, "projectId");
    if (projectId) {
      const project = await this.db.collection(PROJECTS_COLLECTION).findOne({
        _id: projectId,
        organizationId: this.orgId,
      });
      if (!project && validateReferences) {
        throw new CostGuardrailValidationError("Project not found");
      }
      if (project?.teamId && teamId && !project.teamId.equals(teamId)) {
        throw new CostGuardrailValidationError(
          "Project does not belong to the selected team",
        );
      }
      return { projectId, teamId: project?.teamId ?? teamId };
    }
    if (teamId && validateReferences) {
      const team = await this.db.collection("teams").findOne({
        _id: teamId,
        organizationId: this.orgId,
      });
      if (!team) throw new CostGuardrailValidationError("Team not found");
    }
    return { teamId };
  }
}

function parseId(value: string | undefined, field: string): ObjectId | undefined {
  if (value == null) return undefined;
  if (!ObjectId.isValid(value)) {
    throw new CostGuardrailValidationError(`${field} is invalid`);
  }
  return new ObjectId(value);
}
