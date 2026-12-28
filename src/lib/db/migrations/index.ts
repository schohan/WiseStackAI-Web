/**
 * Every schema migration, in order. `runMigrations` applies the ones not yet recorded.
 * Add a new migration here; `pnpm db:migrate` and the image's `migrate` command both read this list.
 */
import type { Migration } from "../migration-runner.js";
import { migration001InitSchema } from "./001-init-schema.js";
import { migration002ProviderStatusActiveInactive } from "./002-provider-status-active-inactive.js";
import { migration003BenchmarkScenarios } from "./003-benchmark-scenarios.js";
import { migration004BackfillTeamScopedData } from "./004-backfill-team-scoped-data.js";
import { migration005BenchmarkStatusQueued } from "./005-benchmark-status-queued.js";
import { migration006ProjectStatus } from "./006-project-status.js";
import { migration007ProjectEvalDatasetScope } from "./007-project-eval-dataset-scope.js";
import { migration008BillingMaxProjects } from "./008-billing-max-projects.js";
import { migration009BackfillOrgMemberTeamMemberships } from "./009-backfill-org-member-team-memberships.js";
import { migration010RenameModelsToStagedModels } from "./010-rename-models-to-staged-models.js";
import { migration011RemoveStagedModelSupportFlags } from "./011-remove-staged-model-support-flags.js";
import { migration012BenchmarkDefinitionRuns } from "./012-benchmark-definition-runs.js";
import { migration013RegistryRefreshJobs } from "./013-registry-refresh-jobs.js";
import { migration014InferencePricingFromStaged } from "./014-inference-pricing-from-staged.js";
import { migration015InferenceEnrichmentFromStaged } from "./015-inference-enrichment-from-staged.js";
import { migration016ModelScoring } from "./016-model-scoring.js";
import { migration017ModelTrials } from "./017-model-trials.js";
import { migration018RenameModelTrialsToQuickCompare } from "./018-rename-model-trials-to-quick-compare.js";
import { migration019RegistryRefreshOutcomes } from "./019-registry-refresh-outcomes.js";
import { migration020FinopsWorkloadProfiles } from "./020-finops-workload-profiles.js";
import { migration021FinopsPortfolioGuardrails } from "./021-finops-portfolio-guardrails.js";
import { migration022GovernanceFoundation } from "./022-governance-foundation.js";
import { migration023DriftAlertsWebhooks } from "./023-drift-alerts-webhooks.js";
import { migration024EnterpriseReports } from "./024-enterprise-reports.js";
import { migration025PromptTemplates } from "./025-prompt-templates.js";
import { migration026ProviderConnections } from "./026-provider-connections.js";
import { migration027BillingCommerceEvents } from "./027-billing-commerce-events.js";
import { migration028PlatformJobs } from "./028-platform-jobs.js";
import { migration029CreditSpendIndexes } from "./029-credit-spend-indexes.js";
import { migration030SpendMemberAndProviderCost } from "./030-spend-member-and-provider-cost.js";
import { migration031BenchmarkResultTraces } from "./031-benchmark-result-traces.js";
import { migration032BenchmarkGovernance } from "./032-benchmark-governance.js";
import { migration033ExampleShowcases } from "./033-example-showcases.js";
import { migration034AmazonBedrockLabel } from "./034-amazon-bedrock-label.js";
import { migration035RegistryRefreshSourceIndexes } from "./035-registry-refresh-source-indexes.js";
import { migration036BenchmarkRunIdempotencyIndex } from "./036-benchmark-run-idempotency-index.js";
import { migration037ProjectOwner } from "./037-project-owner.js";
import { migration038DecisionComments } from "./038-decision-comments.js";
import { migration039ModelAccessFromPolicies } from "./039-model-access-from-policies.js";
import { migration040ApprovalPerScenario } from "./040-approval-per-scenario.js";
import { migration041BenchmarkPromptChoice } from "./041-benchmark-prompt-choice.js";
import { migration042JobQueue } from "./042-job-queue.js";
import { migration043BenchmarkRunJobs } from "./043-benchmark-run-jobs.js";
import { migration044AuthRateLimits } from "./044-auth-rate-limits.js";
import { migration045QuickCompareAttachmentsAndChoice } from "./045-quick-compare-attachments-and-choice.js";
import { migration046DriftPromptWatches } from "./046-drift-prompt-watches.js";
import { migration047ApiRateLimits } from "./047-api-rate-limits.js";
import { migration048DatasetVersionNumbers } from "./048-dataset-version-numbers.js";
import { migration049UnknownCosts } from "./049-unknown-costs.js";
import { migration050BenchmarkSchedules } from "./050-benchmark-schedules.js";
import { migration051PaymentSafety } from "./051-payment-safety.js";
import { migration052CreditLimits } from "./052-credit-limits.js";
import { migration053CreditRequests } from "./053-credit-requests.js";

export const ALL_MIGRATIONS: Migration[] = [
  migration001InitSchema,
  migration002ProviderStatusActiveInactive,
  migration003BenchmarkScenarios,
  migration004BackfillTeamScopedData,
  migration005BenchmarkStatusQueued,
  migration006ProjectStatus,
  migration007ProjectEvalDatasetScope,
  migration008BillingMaxProjects,
  migration009BackfillOrgMemberTeamMemberships,
  migration010RenameModelsToStagedModels,
  migration011RemoveStagedModelSupportFlags,
  migration012BenchmarkDefinitionRuns,
  migration013RegistryRefreshJobs,
  migration014InferencePricingFromStaged,
  migration015InferenceEnrichmentFromStaged,
  migration016ModelScoring,
  migration017ModelTrials,
  migration018RenameModelTrialsToQuickCompare,
  migration019RegistryRefreshOutcomes,
  migration020FinopsWorkloadProfiles,
  migration021FinopsPortfolioGuardrails,
  migration022GovernanceFoundation,
  migration023DriftAlertsWebhooks,
  migration024EnterpriseReports,
  migration025PromptTemplates,
  migration026ProviderConnections,
  migration027BillingCommerceEvents,
  migration028PlatformJobs,
  migration029CreditSpendIndexes,
  migration030SpendMemberAndProviderCost,
  migration031BenchmarkResultTraces,
  migration032BenchmarkGovernance,
  migration033ExampleShowcases,
  migration034AmazonBedrockLabel,
  migration035RegistryRefreshSourceIndexes,
  migration036BenchmarkRunIdempotencyIndex,
  migration037ProjectOwner,
  migration038DecisionComments,
  migration039ModelAccessFromPolicies,
  migration040ApprovalPerScenario,
  migration041BenchmarkPromptChoice,
  migration042JobQueue,
  migration043BenchmarkRunJobs,
  migration044AuthRateLimits,
  migration045QuickCompareAttachmentsAndChoice,
  migration046DriftPromptWatches,
  migration047ApiRateLimits,
  migration048DatasetVersionNumbers,
  migration049UnknownCosts,
  migration050BenchmarkSchedules,
  migration051PaymentSafety,
  migration052CreditLimits,
  migration053CreditRequests,
];
