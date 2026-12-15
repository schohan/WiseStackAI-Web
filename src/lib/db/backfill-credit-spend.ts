/**
 * One-shot backfill of credit spend scope for historical eval and model-match charges.
 * Run with: npx tsx src/lib/db/backfill-credit-spend.ts
 */
import "dotenv/config";
import { MongoClient } from "mongodb";
import { getDatabaseConfig } from "../db-config.js";
import { backfillCreditSpend } from "../features/spend/workflows/reporting/credit-spend-backfill.js";

async function main(): Promise<void> {
  const config = getDatabaseConfig();
  const dbName = config.database ?? "wisestackai";
  console.log(`[backfill-credit-spend] Connecting to ${dbName} …`);
  const client = new MongoClient(config.url);
  try {
    await client.connect();
    const result = await backfillCreditSpend(client.db(dbName));
    console.log(
      `[backfill-credit-spend] charges=${result.chargesUpdated} refunds=${result.refundsUpdated} skipped=${result.skipped}`,
    );
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("[backfill-credit-spend] Fatal error:", err);
  process.exit(1);
});
