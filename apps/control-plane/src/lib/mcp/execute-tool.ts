import { ObjectId, type Db } from "mongodb";
import { AnalysisService } from "../modules/analysis/analysis.service";
import { InsufficientCreditsError } from "../features/billing/workflows/accounts/billing.schema";
import { BillingService } from "../features/billing/workflows/accounts/billing.service";
import { CreditSpendService } from "../features/spend/workflows/reporting/credit-spend.service";
import type { CreditSpendQuery } from "../features/spend/workflows/reporting/credit-spend.service";
import { isCreditUsageReason } from "../features/billing/workflows/accounts/billing.schema";
import {
  createPortalSession,
  getOrCreateStripeCustomer,
  isStripeConfigured,
} from "../features/billing/workflows/accounts/stripe";
import { BillingAccountNotFoundError } from "../features/billing/workflows/accounts/billing.schema";
import { BenchmarkService } from "../features/benchmarks/workflows/runs/benchmark.service";
import type { CreateBenchmarkInput } from "../features/benchmarks/workflows/runs/benchmark.schema";
import { QuickCompareService } from "../features/quick-compare/workflows/quick-compare/quick-compare.service";
import {
  QuickCompareFeatureDisabledError,
  QuickCompareInvalidStateError,
  QuickCompareNotFoundError,
} from "../features/quick-compare/workflows/quick-compare/quick-compare.schema";
import { ScoringProfileValidationError } from "../features/model-scoring/workflows/scoring/model-scoring.schema";
import { ModelScoringService } from "../features/model-scoring/workflows/scoring/model-scoring.service";
import { getCapability } from "../agent-access/catalog";
import { isBenchmarksEnabled } from "../features/benchmarks/workflows/runs/benchmark-access";

export interface ToolActor {
  orgId: ObjectId;
  userId: ObjectId;
  headers: Headers;
}

export interface ToolFailure {
  ok: false;
  code: string;
  message: string;
}

export interface ToolSuccess {
  ok: true;
  data: unknown;
}

export type ToolResult = ToolSuccess | ToolFailure;

export interface ToolServices {
  scoring: Pick<ModelScoringService, "previewTopN">;
  analysis: Pick<AnalysisService, "compareModels">;
  matcher: Pick<
    QuickCompareService,
    "estimateForCategory" | "createAndRun" | "getQuickCompare" | "setWinner"
  >;
  benchmarks: Pick<
    BenchmarkService,
    | "getEstimatedCreditCost"
    | "createBenchmark"
    | "runBenchmark"
    | "getBenchmark"
    | "getResults"
  >;
  billing: Pick<BillingService, "getBalance" | "getBillingStatus">;
  spend: Pick<CreditSpendService, "summarize">;
  openPortal: (returnUrl: string) => Promise<{ url: string }>;
}

function fail(code: string, message: string): ToolFailure {
  return { ok: false, code, message };
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function parseSpendDate(value: string, bound: "from" | "to"): Date | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(bound === "to" ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string");
}

function oid(id: string, label: string): ObjectId | ToolFailure {
  if (!ObjectId.isValid(id)) return fail("VALIDATION_ERROR", `${label} is invalid`);
  return new ObjectId(id);
}

export function defaultToolServices(db: Db, actor: ToolActor): ToolServices {
  return {
    scoring: new ModelScoringService(db),
    analysis: new AnalysisService(db, actor.orgId),
    matcher: new QuickCompareService(db, actor.orgId),
    benchmarks: new BenchmarkService(db, actor.orgId),
    billing: new BillingService(db, actor.orgId),
    spend: new CreditSpendService(db, actor.orgId),
    openPortal: async (returnUrl: string) => {
      if (!isStripeConfigured()) {
        throw Object.assign(new Error("Billing is not configured"), {
          code: "STRIPE_NOT_CONFIGURED",
        });
      }
      const customerId = await getOrCreateStripeCustomer({
        orgId: actor.orgId,
        db,
        email: undefined,
        name: undefined,
      });
      return createPortalSession(customerId, returnUrl);
    },
  };
}

export function mapToolError(err: unknown): ToolFailure {
  if (err instanceof InsufficientCreditsError) {
    return fail("INSUFFICIENT_CREDITS", err.message);
  }
  if (err instanceof QuickCompareFeatureDisabledError) {
    return fail("FEATURE_DISABLED", err.message);
  }
  if (
    err instanceof QuickCompareInvalidStateError ||
    err instanceof ScoringProfileValidationError
  ) {
    return fail("VALIDATION_ERROR", err.message);
  }
  if (err instanceof QuickCompareNotFoundError) {
    return fail("NOT_FOUND", err.message);
  }
  if (err instanceof BillingAccountNotFoundError) {
    return fail("BILLING_NOT_FOUND", err.message);
  }
  if (err && typeof err === "object" && "code" in err && err.code === "STRIPE_NOT_CONFIGURED") {
    return fail("STRIPE_NOT_CONFIGURED", "Billing is not configured");
  }
  const message = err instanceof Error ? err.message : "Tool failed";
  return fail("INTERNAL_ERROR", message);
}

export async function executeTool(
  db: Db,
  actor: ToolActor,
  toolName: string,
  args: Record<string, unknown>,
  services: ToolServices = defaultToolServices(db, actor),
): Promise<ToolResult> {
  const capability = getCapability(toolName);
  if (!capability) return fail("UNKNOWN_TOOL", `Unknown tool "${toolName}"`);

  if (capability.mcpTool.includes("benchmark")) {
    if (!(await isBenchmarksEnabled(db, actor.orgId))) {
      return fail("FEATURE_DISABLED", "Benchmarks are not enabled for this organization");
    }
  }

  const ctx = { headers: actor.headers, actorId: actor.userId };

  try {
    switch (capability.mcpTool) {
      case "find_cheap_models": {
        const categoryId = asString(args.categoryId);
        if (!categoryId) return fail("VALIDATION_ERROR", "categoryId is required");
        const data = await services.scoring.previewTopN({
          categoryId,
          providerSlugs: asStringArray(args.providerSlugs),
          topN: asNumber(args.topN),
        });
        return { ok: true, data };
      }
      case "compare_models": {
        const modelIds = asStringArray(args.modelIds);
        if (!modelIds?.length) return fail("VALIDATION_ERROR", "modelIds is required");
        const data = await services.analysis.compareModels(modelIds, asString(args.presetId));
        return { ok: true, data };
      }
      case "estimate_quick_compare": {
        const categoryId = asString(args.categoryId);
        if (!categoryId) return fail("VALIDATION_ERROR", "categoryId is required");
        const data = await services.matcher.estimateForCategory({
          categoryId,
          providerSlugs: asStringArray(args.providerSlugs),
          topN: asNumber(args.topN),
        });
        return { ok: true, data };
      }
      case "run_quick_compare": {
        const presetId = asString(args.presetId);
        const categoryId = asString(args.categoryId);
        const prompt = asString(args.prompt);
        if (!presetId || !categoryId || !prompt) {
          return fail("VALIDATION_ERROR", "presetId, categoryId, and prompt are required");
        }
        const trial = await services.matcher.createAndRun(
          {
            presetId,
            categoryId,
            prompt,
            context: asString(args.context),
            providerSlugs: asStringArray(args.providerSlugs),
            topN: asNumber(args.topN),
            inferenceIds: asStringArray(args.inferenceIds),
            teamId: asString(args.teamId),
            projectId: asString(args.projectId),
          },
          ctx,
        );
        return {
          ok: true,
          data: { matchId: trial._id.toString(), status: trial.status },
        };
      }
      case "get_quick_compare": {
        const matchId = asString(args.matchId);
        if (!matchId) return fail("VALIDATION_ERROR", "matchId is required");
        const id = oid(matchId, "matchId");
        if (id instanceof ObjectId === false) return id;
        const trial = await services.matcher.getQuickCompare(id, ctx);
        return {
          ok: true,
          data: { matchId: trial._id.toString(), status: trial.status, trial },
        };
      }
      case "set_quick_compare_winner": {
        const matchId = asString(args.matchId);
        const inferenceId = asString(args.inferenceId);
        if (!matchId || !inferenceId) {
          return fail("VALIDATION_ERROR", "matchId and inferenceId are required");
        }
        const id = oid(matchId, "matchId");
        if (!(id instanceof ObjectId)) return id;
        const result = await services.matcher.setWinner(
          id,
          { inferenceId, benchmarkId: asString(args.benchmarkId) },
          ctx,
        );
        return { ok: true, data: result };
      }
      case "estimate_benchmark": {
        const benchmarkId = asString(args.benchmarkId);
        if (!benchmarkId) return fail("VALIDATION_ERROR", "benchmarkId is required");
        const id = oid(benchmarkId, "benchmarkId");
        if (!(id instanceof ObjectId)) return id;
        const data = await services.benchmarks.getEstimatedCreditCost(id);
        return { ok: true, data };
      }
      case "create_benchmark": {
        const name = asString(args.name);
        const teamId = asString(args.teamId);
        if (!name || !teamId) return fail("VALIDATION_ERROR", "name and teamId are required");
        const input: CreateBenchmarkInput = {
          name,
          teamId,
          datasetId: asString(args.datasetId),
          datasetVersion: asNumber(args.datasetVersion),
          modelIds: asStringArray(args.modelIds),
          presetId: asString(args.presetId),
          draft: args.draft === true,
        };
        const created = await services.benchmarks.createBenchmark(input, ctx);
        return {
          ok: true,
          data: { benchmarkId: created._id.toString(), status: created.status },
        };
      }
      case "run_benchmark": {
        const benchmarkId = asString(args.benchmarkId);
        if (!benchmarkId) return fail("VALIDATION_ERROR", "benchmarkId is required");
        const id = oid(benchmarkId, "benchmarkId");
        if (!(id instanceof ObjectId)) return id;
        const run = await services.benchmarks.runBenchmark(id, ctx);
        const runId =
          "runId" in run && typeof run.runId === "string"
            ? run.runId
            : run._id.toString();
        return {
          ok: true,
          data: { benchmarkId: run._id.toString(), runId, status: run.status },
        };
      }
      case "get_benchmark": {
        const benchmarkId = asString(args.benchmarkId);
        if (!benchmarkId) return fail("VALIDATION_ERROR", "benchmarkId is required");
        const id = oid(benchmarkId, "benchmarkId");
        if (!(id instanceof ObjectId)) return id;
        const benchmark = await services.benchmarks.getBenchmark(id, ctx);
        if (!benchmark) return fail("NOT_FOUND", "Benchmark not found");
        return {
          ok: true,
          data: { benchmarkId: benchmark._id.toString(), status: benchmark.status, benchmark },
        };
      }
      case "get_benchmark_results": {
        const benchmarkId = asString(args.benchmarkId);
        if (!benchmarkId) return fail("VALIDATION_ERROR", "benchmarkId is required");
        const id = oid(benchmarkId, "benchmarkId");
        if (!(id instanceof ObjectId)) return id;
        const data = await services.benchmarks.getResults(
          id,
          asNumber(args.skip) ?? 0,
          asNumber(args.limit) ?? 100,
          ctx,
        );
        return { ok: true, data };
      }
      case "get_credits": {
        const balance = await services.billing.getBalance();
        return { ok: true, data: { balance } };
      }
      case "get_credit_spend": {
        const query: CreditSpendQuery = {};
        const from = asString(args.from);
        const to = asString(args.to);
        if (from) {
          const parsed = parseSpendDate(from, "from");
          if (!parsed) return fail("VALIDATION_ERROR", "from is invalid");
          query.from = parsed;
        }
        if (to) {
          const parsed = parseSpendDate(to, "to");
          if (!parsed) return fail("VALIDATION_ERROR", "to is invalid");
          query.to = parsed;
        }
        const teamId = asString(args.teamId);
        const projectId = asString(args.projectId);
        const workspaceId = asString(args.workspaceId);
        if (teamId) {
          const id = oid(teamId, "teamId");
          if (!(id instanceof ObjectId)) return id;
          query.teamId = id;
        }
        if (projectId) {
          const id = oid(projectId, "projectId");
          if (!(id instanceof ObjectId)) return id;
          query.projectId = id;
        }
        if (workspaceId) {
          const id = oid(workspaceId, "workspaceId");
          if (!(id instanceof ObjectId)) return id;
          query.workspaceId = id;
        }
        const reason = asString(args.reason);
        if (reason) {
          if (!isCreditUsageReason(reason)) return fail("VALIDATION_ERROR", "reason is invalid");
          query.reason = reason;
        }
        const summary = await services.spend.summarize(query);
        return { ok: true, data: summary };
      }
      case "get_billing_status": {
        const status = await services.billing.getBillingStatus();
        return { ok: true, data: status };
      }
      case "open_billing_portal": {
        const returnUrl = asString(args.returnUrl);
        if (!returnUrl) return fail("VALIDATION_ERROR", "returnUrl is required");
        const session = await services.openPortal(returnUrl);
        return { ok: true, data: { url: session.url } };
      }
      default:
        return fail("UNKNOWN_TOOL", `Unknown tool "${toolName}"`);
    }
  } catch (err) {
    return mapToolError(err);
  }
}
