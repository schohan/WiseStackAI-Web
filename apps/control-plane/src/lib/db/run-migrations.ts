/**
 * CLI entry point — run with: npx tsx src/lib/db/run-migrations.ts
 *
 * Uses database config from db-config (which reads env via config.ts).
 */

import "dotenv/config";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { runMigrations } from "./migration-runner.js";
import { migration001InitSchema } from "./migrations/001-init-schema.js";
import { migration002ProviderStatusActiveInactive } from "./migrations/002-provider-status-active-inactive.js";
import { migration003EvaluationScenarios } from "./migrations/003-evaluation-scenarios.js";
import { migration004BackfillTeamScopedData } from "./migrations/004-backfill-team-scoped-data.js";
import { migration005EvaluationStatusQueued } from "./migrations/005-evaluation-status-queued.js";
import { migration006PresetStatus } from "./migrations/006-preset-status.js";
import { migration007WorkspaceEvalDatasetScope } from "./migrations/007-workspace-eval-dataset-scope.js";
import { migration008BillingMaxWorkspaces } from "./migrations/008-billing-max-workspaces.js";
import { migration009BackfillOrgMemberTeamMemberships } from "./migrations/009-backfill-org-member-team-memberships.js";
import { migration010RenameModelsToStagedModels } from "./migrations/010-rename-models-to-staged-models.js";
import { migration011RemoveStagedModelSupportFlags } from "./migrations/011-remove-staged-model-support-flags.js";
import { migration012EvaluationDefinitionRuns } from "./migrations/012-evaluation-definition-runs.js";
import { migration013RegistryRefreshJobs } from "./migrations/013-registry-refresh-jobs.js";
import { migration014InferencePricingFromStaged } from "./migrations/014-inference-pricing-from-staged.js";
import { migration015InferenceEnrichmentFromStaged } from "./migrations/015-inference-enrichment-from-staged.js";
import { migration016ModelScoring } from "./migrations/016-model-scoring.js";
import { migration017ModelTrials } from "./migrations/017-model-trials.js";
import { migration018RenameModelTrialsToModelMatcher } from "./migrations/018-rename-model-trials-to-model-matcher.js";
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
import { migration031EvaluationResultTraces } from "./migrations/031-evaluation-result-traces.js";
import { migration032EvaluationGovernance } from "./migrations/032-evaluation-governance.js";
import { migration033ExampleShowcases } from "./migrations/033-example-showcases.js";
import { migration034AmazonBedrockLabel } from "./migrations/034-amazon-bedrock-label.js";

const ALL_MIGRATIONS = [
  migration001InitSchema,
  migration002ProviderStatusActiveInactive,
  migration003EvaluationScenarios,
  migration004BackfillTeamScopedData,
  migration005EvaluationStatusQueued,
  migration006PresetStatus,
  migration007WorkspaceEvalDatasetScope,
  migration008BillingMaxWorkspaces,
  migration009BackfillOrgMemberTeamMemberships,
  migration010RenameModelsToStagedModels,
  migration011RemoveStagedModelSupportFlags,
  migration012EvaluationDefinitionRuns,
  migration013RegistryRefreshJobs,
  migration014InferencePricingFromStaged,
  migration015InferenceEnrichmentFromStaged,
  migration016ModelScoring,
  migration017ModelTrials,
  migration018RenameModelTrialsToModelMatcher,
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
  migration031EvaluationResultTraces,
  migration032EvaluationGovernance,
  migration033ExampleShowcases,
  migration034AmazonBedrockLabel,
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
