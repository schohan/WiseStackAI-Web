/**
 * CLI entry point — run with: npx tsx src/lib/db/run-migrations.ts
 *
 * Uses database config from db-config (which reads env via config.ts).
 */

import "../load-env.js";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { runMigrations } from "./migration-runner.js";
import { migration001InitSchema } from "./migrations/001-init-schema.js";
import { migration002ProviderStatusActiveInactive } from "./migrations/002-provider-status-active-inactive.js";
import { migration003BenchmarkScenarios } from "./migrations/003-benchmark-scenarios.js";
import { migration004BackfillTeamScopedData } from "./migrations/004-backfill-team-scoped-data.js";
import { migration005BenchmarkStatusQueued } from "./migrations/005-benchmark-status-queued.js";
import { migration006ProjectStatus } from "./migrations/006-project-status.js";
import { migration007ProjectEvalDatasetScope } from "./migrations/007-project-eval-dataset-scope.js";
import { migration008BillingMaxProjects } from "./migrations/008-billing-max-projects.js";
import { migration009BackfillOrgMemberTeamMemberships } from "./migrations/009-backfill-org-member-team-memberships.js";
import { migration010RenameModelsToStagedModels } from "./migrations/010-rename-models-to-staged-models.js";
import { migration011RemoveStagedModelSupportFlags } from "./migrations/011-remove-staged-model-support-flags.js";
import { migration012BenchmarkDefinitionRuns } from "./migrations/012-benchmark-definition-runs.js";
import { migration013RegistryRefreshJobs } from "./migrations/013-registry-refresh-jobs.js";
import { migration014InferencePricingFromStaged } from "./migrations/014-inference-pricing-from-staged.js";
import { migration015InferenceEnrichmentFromStaged } from "./migrations/015-inference-enrichment-from-staged.js";
import { migration016ModelScoring } from "./migrations/016-model-scoring.js";
import { migration017ModelTrials } from "./migrations/017-model-trials.js";
import { migration018RenameModelTrialsToQuickCompare } from "./migrations/018-rename-model-trials-to-quick-compare.js";
import { migration019RegistryRefreshOutcomes } from "./migrations/019-registry-refresh-outcomes.js";
import { migration020FinopsWorkloadProfiles } from "./migrations/020-finops-workload-profiles.js";
import { migration021FinopsPortfolioGuardrails } from "./migrations/021-finops-portfolio-guardrails.js";
import { migration022GovernanceFoundation } from "./migrations/022-governance-foundation.js";
import { migration023DriftAlertsWebhooks } from "./migrations/023-drift-alerts-webhooks.js";
import { migration024EnterpriseReports } from "./migrations/024-enterprise-reports.js";
import { migration025PromptTemplates } from "./migrations/025-prompt-templates.js";
import { migration026ProviderConnections } from "./migrations/026-provider-connections.js";
import { migration027BillingCommerceEvents } from "./migrations/027-billing-commerce-events.js";
import { migration028PlatformJobs } from "./migrations/028-platform-jobs.js";
import { migration029CreditSpendIndexes } from "./migrations/029-credit-spend-indexes.js";
import { migration030SpendMemberAndProviderCost } from "./migrations/030-spend-member-and-provider-cost.js";
import { migration031BenchmarkResultTraces } from "./migrations/031-benchmark-result-traces.js";
import { migration032BenchmarkGovernance } from "./migrations/032-benchmark-governance.js";
import { migration033ExampleShowcases } from "./migrations/033-example-showcases.js";
import { migration034AmazonBedrockLabel } from "./migrations/034-amazon-bedrock-label.js";
import { migration035RegistryRefreshSourceIndexes } from "./migrations/035-registry-refresh-source-indexes.js";
import { migration036BenchmarkRunIdempotencyIndex } from "./migrations/036-benchmark-run-idempotency-index.js";
import { migration037ProjectOwner } from "./migrations/037-project-owner.js";
import { migration038DecisionComments } from "./migrations/038-decision-comments.js";
import { migration039ModelAccessFromPolicies } from "./migrations/039-model-access-from-policies.js";
import { migration040ApprovalPerScenario } from "./migrations/040-approval-per-scenario.js";
import { migration041BenchmarkPromptChoice } from "./migrations/041-benchmark-prompt-choice.js";
import { migration042JobQueue } from "./migrations/042-job-queue.js";
import { migration043BenchmarkRunJobs } from "./migrations/043-benchmark-run-jobs.js";

const ALL_MIGRATIONS = [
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
];

async function main(): Promise<void> {
  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";

  console.log(`[run-migrations] Connecting to ${dbName} …`);

  const client = new MongoClient(config.url);

  try {
    await client.connect();
    const db = client.db(dbName);
    await runMigrations(db, ALL_MIGRATIONS);
  } finally {
    await client.close();
    console.log("[run-migrations] Connection closed.");
  }
}

main().catch((err) => {
  console.error("[run-migrations] Fatal error:", err);
  process.exit(1);
});
