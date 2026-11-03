import type { Db } from "mongodb";
import { WEBHOOK_DELIVERIES_COLLECTION } from "../../modules/webhook/webhook.schema.js";
import { EVALUATIONS_COLLECTION } from "../../features/evaluations/workflows/runs/evaluation.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration032EvaluationGovernance: Migration = {
  name: "evaluation-governance",
  version: 32,
  async up(db: Db): Promise<void> {
    await db.collection(EVALUATIONS_COLLECTION).createIndex(
      { organizationId: 1, definitionId: 1, idempotencyKey: 1 },
      {
        unique: true,
        sparse: true,
        name: "evaluationRun_definition_idempotency_unique",
      },
    );
    await db.collection(WEBHOOK_DELIVERIES_COLLECTION).createIndex(
      { organizationId: 1, webhookId: 1, idempotencyKey: 1 },
      {
        unique: true,
        sparse: true,
        name: "webhookDelivery_outbox_idempotency_unique",
      },
    );
    await db.collection(EVALUATIONS_COLLECTION).createIndex(
      { organizationId: 1, "dataPolicy.retentionDays": 1, completedAt: 1 },
      { name: "evaluationRetention_expiry_scan" },
    );
  },
};
