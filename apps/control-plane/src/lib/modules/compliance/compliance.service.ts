import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import {
  PROVIDERS_COLLECTION,
  STAGED_MODELS_COLLECTION,
  type ModelDocument,
  type ProviderDocument,
} from "../../features/model-registry/workflows/catalog/model-registry.schema";
import { CompliancePolicyRepository } from "./compliance.repository";
import {
  COMPLIANCE_FRAMEWORKS,
  type ComplianceEvaluation,
  type ComplianceFramework,
  type CompliancePolicyDocument,
  type CompliancePolicyInput,
  CompliancePolicyNotFoundError,
  CompliancePolicyViolationError,
  ComplianceValidationError,
} from "./compliance.schema";
import { evaluateModelCompliance } from "./policy-evaluator";
import { getComplianceAccess } from "./compliance-access";

interface ComplianceContext {
  actorId: ObjectId;
  headers: Headers;
}

export class ComplianceService {
  private repo: CompliancePolicyRepository;
  private audit: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new CompliancePolicyRepository(db, orgId);
    this.audit = new AuditLogRepository(db);
  }

  listPolicies(): Promise<CompliancePolicyDocument[]> {
    return this.repo.list();
  }

  getPolicy(id: ObjectId): Promise<CompliancePolicyDocument | null> {
    return this.repo.findById(id);
  }

  async createPolicy(input: CompliancePolicyInput, ctx: ComplianceContext) {
    const normalized = this.validate(input);
    const policy = await this.repo.create(normalized, ctx.actorId);
    await this.log("compliance.policy_create", policy, null, policy, ctx);
    return policy;
  }

  async updatePolicy(id: ObjectId, input: CompliancePolicyInput, ctx: ComplianceContext) {
    const before = await this.repo.findById(id);
    if (!before) throw new CompliancePolicyNotFoundError(id.toString());
    const policy = await this.repo.update(id, this.validate(input, before), ctx.actorId);
    if (!policy) throw new CompliancePolicyNotFoundError(id.toString());
    await this.log("compliance.policy_update", policy, before, policy, ctx);
    return policy;
  }

  async deletePolicy(id: ObjectId, ctx: ComplianceContext): Promise<void> {
    const before = await this.repo.findById(id);
    if (!before) throw new CompliancePolicyNotFoundError(id.toString());
    await this.repo.delete(id);
    await this.log("compliance.policy_delete", before, before, null, ctx);
  }

  async evaluateModels(models: ModelDocument[]): Promise<Map<string, ComplianceEvaluation>> {
    const policies = await this.repo.list(true);
    if (policies.length === 0 || !(await getComplianceAccess(this.db, this.orgId)).policiesEnabled) {
      return new Map(models.map((model) => [
        model._id.toString(),
        evaluateModelCompliance(model, undefined, []),
      ]));
    }
    const providerIds = [...new Set(models.map((model) => model.providerId.toString()))]
      .map((id) => new ObjectId(id));
    const providers = await this.db
      .collection<ProviderDocument>(PROVIDERS_COLLECTION)
      .find({ _id: { $in: providerIds } })
      .toArray();
    const byProvider = new Map(providers.map((provider) => [provider._id.toString(), provider]));
    return new Map(models.map((model) => [
      model._id.toString(),
      evaluateModelCompliance(model, byProvider.get(model.providerId.toString()), policies),
    ]));
  }

  async filterModels(models: ModelDocument[]): Promise<{
    allowed: ModelDocument[];
    benchmarks: Map<string, ComplianceEvaluation>;
  }> {
    const benchmarks = await this.evaluateModels(models);
    return {
      allowed: models.filter((model) => benchmarks.get(model._id.toString())?.decision === "compliant"),
      benchmarks,
    };
  }

  async assertModelsAllowed(modelIds: string[]): Promise<void> {
    if (modelIds.length === 0) return;
    const ids = modelIds.map((id) => new ObjectId(id));
    const models = await this.db
      .collection<ModelDocument>(STAGED_MODELS_COLLECTION)
      .find({ _id: { $in: ids }, status: "active" })
      .toArray();
    const benchmarks = await this.evaluateModels(models);
    const blocked = Object.fromEntries(
      [...benchmarks].filter(([, result]) => result.decision !== "compliant"),
    );
    if (models.length !== ids.length || Object.keys(blocked).length > 0) {
      throw new CompliancePolicyViolationError(blocked);
    }
  }

  async getPosture() {
    const approvedModels = await this.db.collection("benchmarks").find({
      organizationId: this.orgId,
      approvedModel: { $exists: true },
    }).sort({ updatedAt: -1 }).toArray();
    const latest = new Map<string, typeof approvedModels[number]>();
    for (const approvedModel of approvedModels) {
      const key = approvedModel.projectId?.toString() ?? approvedModel._id.toString();
      if (!latest.has(key)) latest.set(key, approvedModel);
    }
    const ids = [...latest.values()]
      .map((entry) => entry.approvedModel?.modelId)
      .filter((id): id is string => typeof id === "string" && ObjectId.isValid(id));
    const models = ids.length
      ? await this.db.collection<ModelDocument>(STAGED_MODELS_COLLECTION)
          .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray()
      : [];
    const benchmarks = await this.evaluateModels(models);
    const modelMap = new Map(models.map((model) => [model._id.toString(), model]));
    const items = [...latest.values()].map((entry) => {
      const modelId = entry.approvedModel?.modelId as string;
      const model = modelMap.get(modelId);
      return {
        benchmarkId: entry._id.toString(),
        projectId: entry.projectId?.toString() ?? null,
        modelId,
        modelName: model?.displayName ?? "Unknown model",
        registryUpdatedAt: model?.updatedAt ?? null,
        policyEvaluation: benchmarks.get(modelId) ?? {
          decision: "manual_review",
          reasons: ["ApprovedModel is missing from the current registry"],
          policyIds: [],
          evaluatedAt: new Date(),
        },
      };
    });
    return {
      counts: {
        compliant: items.filter((item) => item.policyEvaluation.decision === "compliant").length,
        noncompliant: items.filter((item) => item.policyEvaluation.decision === "noncompliant").length,
        manualReview: items.filter((item) => item.policyEvaluation.decision === "manual_review").length,
      },
      approvedModels: items,
      label: "Current registry metadata evaluated against current active policies",
    };
  }

  private validate(
    input: CompliancePolicyInput,
    current?: CompliancePolicyDocument,
  ): Required<Omit<CompliancePolicyInput, "description">> & { description?: string } {
    const name = input.name?.trim();
    if (!name) throw new ComplianceValidationError("name is required");
    const frameworks = input.frameworks ?? current?.frameworks ?? [];
    if (frameworks.some((value) => !COMPLIANCE_FRAMEWORKS.includes(value as ComplianceFramework))) {
      throw new ComplianceValidationError("Only HIPAA, GDPR, and SOC2 are supported");
    }
    const values = (next: string[] | undefined, fallback: string[] = []) =>
      [...new Set((next ?? fallback).map((value) => value.trim().toLowerCase()).filter(Boolean))];
    const allowedRegions = values(input.allowedRegions, current?.allowedRegions);
    const deniedRegions = values(input.deniedRegions, current?.deniedRegions);
    const allowedProviders = values(input.allowedProviders, current?.allowedProviders);
    const deniedProviders = values(input.deniedProviders, current?.deniedProviders);
    if (allowedRegions.some((value) => deniedRegions.includes(value))) {
      throw new ComplianceValidationError("A region cannot be both allowed and denied");
    }
    if (allowedProviders.some((value) => deniedProviders.includes(value))) {
      throw new ComplianceValidationError("A provider cannot be both allowed and denied");
    }
    return {
      name,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      frameworks,
      allowedRegions,
      deniedRegions,
      allowedProviders,
      deniedProviders,
      status: input.status ?? current?.status ?? "active",
    };
  }

  private log(
    action: "compliance.policy_create" | "compliance.policy_update" | "compliance.policy_delete",
    resource: CompliancePolicyDocument,
    before: CompliancePolicyDocument | null,
    after: CompliancePolicyDocument | null,
    ctx: ComplianceContext,
  ) {
    return this.audit.log(createAuditEntry({
      organizationId: this.orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action,
      resourceType: "compliancePolicy",
      resourceId: resource._id,
      before: before as unknown as Record<string, unknown> | null,
      after: after as unknown as Record<string, unknown> | null,
      headers: ctx.headers,
    }));
  }
}
