import { assertModelsMeetOrgAccess, hostRoutingFor } from "../model-access/model-access";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { BillingRepository } from "../../features/billing/workflows/accounts/billing.repository";
import { BillingService } from "../../features/billing/workflows/accounts/billing.service";
import { InsufficientCreditsError } from "../../features/billing/workflows/accounts/billing.schema";
import { estimateQuickPromptCredits, CREDIT_COSTS } from "../../features/billing/workflows/accounts/credit-costs";
import {
  buildEqualModelLines,
  refundLedgerOptions,
  selectChargeToReverse,
} from "../../features/spend/workflows/reporting/credit-spend-lines";
import {
  promptHasMedia,
  promptOutputKindsFromModel,
  type GeneratedAsset,
} from "../../generated-output";
import { providerUsageFromWire } from "../../provider-usage";
import { recordProviderCosts } from "../../features/spend/workflows/provider-cost/provider-cost.service";
import { resolveInferenceCredentials } from "../../features/model-ingestion/workflows/source-management/resolve-credentials";
import { PromptTemplateService } from "../prompts/prompt.service";
import { getComplianceAccess } from "../compliance/compliance-access";
import { CompliancePolicyRepository } from "../compliance/compliance.repository";
import { ComplianceService } from "../compliance/compliance.service";
import { InferenceRegistryService } from "../../features/model-registry/workflows/catalog/inference-registry.service";
import { ModelRegistryRepository } from "../../features/model-registry/workflows/catalog/model-registry.repository";
import {
  QuickCompareBackendClient,
  QuickCompareBackendError,
} from "../quick-compare-backend-client";
import { QuickPromptRepository } from "./quick-prompt.repository";
import {
  QUICK_PROMPT_ACTIVE_STATUSES,
  QUICK_PROMPT_MAX_CHARS,
  QUICK_PROMPT_TERMINAL_STATUSES,
  QuickPromptInvalidStateError,
  QuickPromptNotFoundError,
  type QuickPromptDocument,
  type QuickPromptOutput,
} from "./quick-prompt.schema";

export interface QuickPromptContext {
  headers: Headers;
  actorId: ObjectId;
  canManageOrg?: boolean;
}

export interface CreateQuickPromptInput {
  inferenceId: string;
  prompt: string;
  promptTemplateId?: string;
  teamId?: string;
  projectId?: string;
}

function submitErrorMessage(err: unknown): string {
  if (
    err instanceof QuickCompareBackendError &&
    (err.statusCode === 404 || err.message === "not_found")
  ) {
    return "The execution service does not support prompt runs. Restart the local execution plane and try again.";
  }
  return err instanceof Error ? err.message : "Failed to submit prompt";
}

function providerSlugFromInferenceId(inferenceId: string): string {
  const slug = inferenceId.split("/").filter(Boolean)[0];
  return slug ?? "unknown";
}

function optionalObjectId(value: string | undefined, label: string): ObjectId | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (!ObjectId.isValid(trimmed)) {
    throw new QuickPromptInvalidStateError(`${label} is invalid`);
  }
  return new ObjectId(trimmed);
}

function isTerminal(status: QuickPromptDocument["status"]): boolean {
  return (QUICK_PROMPT_TERMINAL_STATUSES as readonly string[]).includes(status);
}

function listedStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function outputModalityTokens(detail: {
  inferenceRaw: Record<string, unknown>;
  catalogRaw?: Record<string, unknown>;
}): string[] {
  const inference = detail.inferenceRaw;
  const catalog = detail.catalogRaw;
  const analysis =
    catalog?.artificialAnalysis &&
    typeof catalog.artificialAnalysis === "object" &&
    !Array.isArray(catalog.artificialAnalysis)
      ? (catalog.artificialAnalysis as Record<string, unknown>)
      : undefined;
  const architecture =
    inference.architecture &&
    typeof inference.architecture === "object" &&
    !Array.isArray(inference.architecture)
      ? (inference.architecture as Record<string, unknown>)
      : undefined;
  return [
    ...listedStrings(analysis?.outputModalities),
    ...listedStrings(inference.output_modalities),
    ...listedStrings(inference.outputModalities),
    ...listedStrings(architecture?.output_modalities),
    ...listedStrings(architecture?.outputModalities),
  ];
}

function generatedAssetsFromWire(
  assets: Array<{
    kind: "image" | "audio" | "video";
    url: string;
    mime_type?: string;
    alt?: string;
    poster_url?: string;
  }> | undefined,
): GeneratedAsset[] | undefined {
  if (!assets?.length) return undefined;
  const mapped = assets.flatMap((asset) => {
    if (asset.kind !== "image" && asset.kind !== "audio" && asset.kind !== "video") return [];
    if (!asset.url.trim()) return [];
    return [
      {
        kind: asset.kind,
        url: asset.url,
        ...(asset.mime_type ? { mimeType: asset.mime_type } : {}),
        ...(asset.alt ? { alt: asset.alt } : {}),
        ...(asset.poster_url ? { posterUrl: asset.poster_url } : {}),
      },
    ];
  });
  return mapped.length > 0 ? mapped : undefined;
}

function isActive(status: QuickPromptDocument["status"]): boolean {
  return (QUICK_PROMPT_ACTIVE_STATUSES as readonly string[]).includes(status);
}

export class QuickPromptService {
  private repo: QuickPromptRepository;
  private billing: BillingService;
  private billingRepo: BillingRepository;
  private auditRepo: AuditLogRepository;
  private registry: InferenceRegistryService;
  private modelRepo: ModelRegistryRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
    private deps?: { backendClient?: QuickCompareBackendClient },
  ) {
    this.repo = new QuickPromptRepository(db, orgId);
    this.billing = new BillingService(db, orgId);
    this.billingRepo = new BillingRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
    this.registry = new InferenceRegistryService(db);
    this.modelRepo = new ModelRegistryRepository(db);
  }

  private get backend(): QuickCompareBackendClient {
    return this.deps?.backendClient ?? new QuickCompareBackendClient();
  }

  async createAndRun(
    input: CreateQuickPromptInput,
    ctx: QuickPromptContext,
  ): Promise<QuickPromptDocument> {
    const inferenceId = input.inferenceId.trim();
    const prompt = input.prompt.trim();
    if (!inferenceId) {
      throw new QuickPromptInvalidStateError("inferenceId is required");
    }
    if (!prompt) {
      throw new QuickPromptInvalidStateError("prompt is required");
    }
    if (prompt.length > QUICK_PROMPT_MAX_CHARS) {
      throw new QuickPromptInvalidStateError(
        `prompt must be at most ${QUICK_PROMPT_MAX_CHARS} characters`,
      );
    }

    const binding = await new PromptTemplateService(this.db, this.orgId).resolveForRun(
      input.promptTemplateId,
      prompt,
      {
        userId: ctx.actorId,
        canManageOrg: ctx.canManageOrg === true,
        headers: ctx.headers,
      },
      { projectId: input.projectId },
    );

    const detail = await this.registry.getInferenceRegistryDetail(inferenceId);
    if (!detail) {
      throw new QuickPromptInvalidStateError("Model not found");
    }
    if (detail.status === "deprecated" || detail.status === "inactive") {
      throw new QuickPromptInvalidStateError(
        `This model is ${detail.status} and cannot be prompted`,
      );
    }

    await this.assertCompliance(detail.catalogModelId);
    await assertModelsMeetOrgAccess(this.db, this.orgId, { by: "inferenceId", ids: [detail.inferenceId] });

    const teamId = optionalObjectId(input.teamId, "teamId");
    const projectId = optionalObjectId(input.projectId, "projectId");
    const creditsEstimated = estimateQuickPromptCredits();
    const now = new Date();
    const run = await this.repo.create({
      organizationId: this.orgId,
      createdBy: ctx.actorId,
      inferenceId: detail.inferenceId,
      displayName: detail.name,
      providerSlug: providerSlugFromInferenceId(detail.inferenceId),
      prompt,
      status: "queued",
      ...(binding.promptTemplateId
        ? {
            promptTemplateId: binding.promptTemplateId,
            promptTemplateEdited: binding.promptTemplateEdited === true,
          }
        : {}),
      ...(teamId ? { teamId } : {}),
      ...(projectId ? { projectId } : {}),
      creditsEstimated,
      creditsCharged: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (creditsEstimated > 0) {
      try {
        await this.billing.deductCredits(
          creditsEstimated,
          "quick_prompt",
          {
            referenceId: run._id.toString(),
            attribution: {
              activityId: run._id.toString(),
              teamId: teamId ?? null,
              projectId: projectId ?? null,
              createdBy: ctx.actorId,
              models: buildEqualModelLines(-creditsEstimated, [
                {
                  inferenceId: detail.inferenceId,
                  displayName: detail.name,
                  providerSlug: providerSlugFromInferenceId(detail.inferenceId),
                  sampleCount: 1,
                  unitCredits: CREDIT_COSTS.quickPrompt,
                  input1kTokens: detail.pricing.input1kTokens,
                  output1kTokens: detail.pricing.output1kTokens,
                  currency: detail.pricing.currency,
                  rateSource: "charge_time",
                },
              ]),
            },
          },
          ctx,
        );
      } catch (err) {
        await this.repo.setStatus(run._id, "failed", {
          errorMessage: err instanceof Error ? err.message : "Insufficient credits",
        });
        throw err;
      }
      await this.repo.update(run._id, { creditsCharged: creditsEstimated });
    }

    const executionJobId = run._id.toString();
    const outputKinds = promptOutputKindsFromModel({
      capabilities: detail.outputModalities,
      outputModalities: outputModalityTokens(detail),
    });
    const resolved = await resolveInferenceCredentials(
      this.db,
      providerSlugFromInferenceId(detail.inferenceId),
    );
    run.billingProvider = resolved?.adapter ?? "unknown";
    if (resolved?.connectionId) run.billingConnectionId = resolved.connectionId;
    await this.repo.update(run._id, {
      billingProvider: run.billingProvider,
      ...(run.billingConnectionId ? { billingConnectionId: run.billingConnectionId } : {}),
    });
    try {
      const hosts = (await hostRoutingFor(this.db, this.orgId, { by: "inferenceId", ids: [detail.inferenceId] }))
        .get(detail.inferenceId)?.hosts;
      await this.backend.submitJob({
        job_id: executionJobId,
        organization_id: this.orgId.toString(),
        prompt,
        models: [
          {
            inference_id: detail.inferenceId,
            display_name: detail.name,
            provider_slug: providerSlugFromInferenceId(detail.inferenceId),
            ...(promptHasMedia(outputKinds) ? { output_modalities: outputKinds } : {}),
            // Host pinning applies only to OpenRouter; a direct adapter (BYOK) has one host.
            ...(hosts && (resolved?.adapter ?? "openrouter") === "openrouter" ? { hosting_only: hosts } : {}),
          },
        ],
        metadata: { source: "quick_prompt" },
      });
    } catch (err) {
      const message = submitErrorMessage(err);
      await this.refundCreditsIfNeeded(run._id, creditsEstimated);
      await this.repo.setStatus(run._id, "failed", { errorMessage: message });
      if (err instanceof QuickCompareBackendError && message !== err.message) {
        throw new QuickCompareBackendError(message, err.statusCode, err.code);
      }
      throw err;
    }

    const queued = await this.repo.update(run._id, { executionJobId });

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "quickprompt.create",
        resourceType: "quickPrompt",
        resourceId: run._id,
        after: {
          inferenceId: detail.inferenceId,
          creditsEstimated,
        },
        headers: ctx.headers,
      }),
    );

    return queued ?? run;
  }

  async estimate(): Promise<{
    creditsEstimated: number;
    balance: number;
    sufficient: boolean;
  }> {
    const creditsEstimated = estimateQuickPromptCredits();
    const balance = await this.billingRepo.getBalance();
    return {
      creditsEstimated,
      balance,
      sufficient: balance >= creditsEstimated,
    };
  }

  async get(runId: ObjectId): Promise<QuickPromptDocument> {
    const run = await this.repo.findById(runId);
    if (!run) throw new QuickPromptNotFoundError(runId.toString());
    if (isActive(run.status) || (run.status === "completed" && !run.output)) {
      return this.syncFromBackend(runId);
    }
    return run;
  }

  async syncFromBackend(runId: ObjectId): Promise<QuickPromptDocument> {
    const run = await this.repo.findById(runId);
    if (!run) throw new QuickPromptNotFoundError(runId.toString());
    if (isTerminal(run.status) && (run.status !== "completed" || run.output)) {
      return run;
    }

    const jobId = run.executionJobId ?? run._id.toString();
    let remote;
    try {
      remote = await this.backend.getStatus(jobId);
    } catch (err) {
      if (err instanceof QuickCompareBackendError && err.statusCode === 404) {
        const updated = await this.repo.setStatus(runId, "failed", {
          errorMessage: "Prompt job not found on execution plane",
        });
        await this.refundCreditsIfNeeded(runId, run.creditsCharged);
        return updated ?? run;
      }
      throw err;
    }

    if (remote.status === "running" || remote.status === "queued") {
      return (
        (await this.repo.setStatus(runId, remote.status, {
          startedAt: remote.status === "running" && !run.startedAt ? new Date() : run.startedAt,
          errorMessage: remote.error_message,
        })) ?? run
      );
    }

    if (remote.status === "failed" || remote.status === "cancelled") {
      const updated = await this.repo.setStatus(runId, remote.status, {
        errorMessage: remote.error_message,
      });
      await this.refundCreditsIfNeeded(runId, run.creditsCharged);
      return updated ?? run;
    }

    if (remote.status === "completed") {
      const results = await this.backend.getResults(jobId);
      const row = results.outputs.find((output) => output.inference_id === run.inferenceId)
        ?? results.outputs[0];
      const usage = row ? providerUsageFromWire(row.usage) : undefined;
      const assets = row ? generatedAssetsFromWire(row.assets) : undefined;
      const output: QuickPromptOutput | undefined = row
        ? {
            text: row.text,
            ...(assets ? { assets } : {}),
            error: row.error,
            latencyMs: row.latency_ms,
            tokenCount: row.token_count ?? usage?.totalTokens,
            ...(usage ? { usage } : {}),
          }
        : undefined;
      const updated = await this.repo.setStatus(runId, "completed", {
        output: output ?? {},
        errorMessage: results.error_message ?? row?.error,
      });
      const cost = usage?.costUsd;
      if (typeof cost === "number" && Number.isFinite(cost)) {
        await recordProviderCosts(this.db, [
          {
            sourceKey: `quick_prompt:${run._id.toString()}`,
            organizationId: this.orgId,
            createdBy: run.createdBy,
            activityId: run._id.toString(),
            reason: "quick_prompt",
            billingProvider: run.billingProvider ?? "unknown",
            ...(run.billingConnectionId ? { connectionId: run.billingConnectionId } : {}),
            modelId: run.inferenceId,
            displayName: run.displayName,
            providerCostUsd: cost,
            ...(usage?.generationId ? { generationId: usage.generationId } : {}),
            ...(usage?.provider ? { servingProvider: usage.provider } : {}),
          },
        ]);
      }
      return updated ?? run;
    }

    return run;
  }

  private async assertCompliance(catalogModelId: string | undefined): Promise<void> {
    const activePolicies = await new CompliancePolicyRepository(this.db, this.orgId).list(true);
    const hasActivePolicies =
      activePolicies.length > 0 &&
      (await getComplianceAccess(this.db, this.orgId)).policiesEnabled;
    if (!hasActivePolicies) return;

    if (!catalogModelId || !ObjectId.isValid(catalogModelId)) {
      throw new QuickPromptInvalidStateError(
        "This model does not satisfy the organization compliance policy",
      );
    }
    const models = await this.modelRepo.findModelsByIds([new ObjectId(catalogModelId)]);
    const compliant = await new ComplianceService(this.db, this.orgId).filterModels(models);
    if (compliant.allowed.length === 0) {
      throw new QuickPromptInvalidStateError(
        "This model does not satisfy the organization compliance policy",
      );
    }
  }

  private async refundCreditsIfNeeded(runId: ObjectId, amount: number): Promise<void> {
    if (amount <= 0) return;
    const referenceId = runId.toString();
    const refunds = await this.billingRepo.getUsageHistory({
      referenceId,
      reason: "refund",
    });

    const charges = await this.billingRepo.getUsageHistory({
      referenceId,
      reason: "quick_prompt",
    });
    if (charges.length === 0) return;

    const charged = charges.reduce((sum, row) => sum + Math.abs(row.amount), 0);
    const refunded = refunds.reduce((sum, row) => sum + Math.abs(row.amount), 0);
    const outstanding = charged - refunded;
    if (outstanding <= 0) return;

    const refundAmount = Math.min(amount, outstanding);
    const charge = selectChargeToReverse(charges, refunds);
    await this.billingRepo.addCredits(
      refundAmount,
      "refund",
      charge
        ? refundLedgerOptions(charge, refundAmount, { referenceId })
        : { referenceId },
    );
  }
}

export { InsufficientCreditsError };

export function serializeQuickPrompt(doc: QuickPromptDocument) {
  return {
    _id: doc._id.toString(),
    inferenceId: doc.inferenceId,
    displayName: doc.displayName,
    providerSlug: doc.providerSlug,
    prompt: doc.prompt,
    promptTemplateId: doc.promptTemplateId?.toString(),
    promptTemplateEdited: doc.promptTemplateEdited,
    teamId: doc.teamId?.toString(),
    projectId: doc.projectId?.toString(),
    status: doc.status,
    output: doc.output
      ? {
          text: doc.output.text,
          assets: doc.output.assets,
          error: doc.output.error,
          latencyMs: doc.output.latencyMs,
          tokenCount: doc.output.tokenCount,
          usage: doc.output.usage,
        }
      : undefined,
    creditsEstimated: doc.creditsEstimated,
    creditsCharged: doc.creditsCharged,
    errorMessage: doc.errorMessage,
    createdAt: doc.createdAt.toISOString(),
    completedAt: doc.completedAt?.toISOString(),
  };
}
