import { ObjectId, type Db } from "mongodb";
import type { Seed } from "./001-rbac.js";
import {
  SYSTEM_CONFIG_COLLECTION,
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_KEYS,
  PLATFORM_DEFAULTS,
  BILLING_TIERS,
  type ConfigScope,
  type ConfigValueType,
} from "../../modules/system-config/system-config.schema.js";

const SYSTEM_ACTOR_ID = new ObjectId("000000000000000000000000");

interface ConfigEntry {
  key: string;
  value: unknown;
  valueType: ConfigValueType;
  scope: ConfigScope;
  scopeId?: string;
  description: string;
}

function buildFeatureFlagEntries(): ConfigEntry[] {
  const entries: ConfigEntry[] = [];

  for (const tier of BILLING_TIERS) {
    const flags = DEFAULT_FEATURE_FLAGS[tier];

    for (const flagKey of FEATURE_FLAG_KEYS) {
      entries.push({
        key: flagKey,
        value: flags[flagKey],
        valueType: "boolean",
        scope: "tier",
        scopeId: tier,
        description: `Feature flag: ${flagKey} for ${tier} tier`,
      });
    }
  }

  return entries;
}

function buildPlatformDefaultEntries(): ConfigEntry[] {
  return [
    {
      key: "benchmarkTimeoutMs",
      value: PLATFORM_DEFAULTS.benchmarkTimeoutMs,
      valueType: "number",
      scope: "global",
      description: "Default benchmark timeout in milliseconds",
    },
    {
      key: "maxConcurrentBenchmarksPerOrg",
      value: PLATFORM_DEFAULTS.maxConcurrentBenchmarksPerOrg,
      valueType: "number",
      scope: "global",
      description: "Maximum concurrent benchmarks per organization",
    },
    {
      key: "maxGoldenDatasetSizeMb",
      value: PLATFORM_DEFAULTS.maxGoldenDatasetSizeMb,
      valueType: "number",
      scope: "global",
      description: "Maximum golden dataset file size in MB",
    },
    {
      key: "apiRateLimitPerMinute",
      value: PLATFORM_DEFAULTS.apiRateLimitPerMinute,
      valueType: "number",
      scope: "global",
      description: "API rate limit (requests per minute per org)",
    },
    {
      key: "maintenanceWindowCron",
      value: PLATFORM_DEFAULTS.maintenanceWindowCron,
      valueType: "string",
      scope: "global",
      description: "Maintenance window cron schedule (empty = no scheduled maintenance)",
    },
    {
      key: "maxQuickCompareAttachments",
      value: PLATFORM_DEFAULTS.maxQuickCompareAttachments,
      valueType: "number",
      scope: "global",
      description: "Most files one comparison can attach",
    },
    {
      key: "maxQuickCompareAttachmentsTotalMb",
      value: PLATFORM_DEFAULTS.maxQuickCompareAttachmentsTotalMb,
      valueType: "number",
      scope: "global",
      description: "Total size, in MB, of the files one comparison can attach",
    },
  ];
}

export const seed003SystemConfig: Seed = {
  name: "system-config-defaults",
  version: 3,
  async run(db: Db): Promise<void> {
    const collection = db.collection(SYSTEM_CONFIG_COLLECTION);
    const now = new Date();

    const allEntries = [
      ...buildFeatureFlagEntries(),
      ...buildPlatformDefaultEntries(),
    ];

    let created = 0;
    let skipped = 0;

    for (const entry of allEntries) {
      const filter: Record<string, unknown> = {
        key: entry.key,
        scope: entry.scope,
      };
      if (entry.scopeId) {
        filter.scopeId = entry.scopeId;
      }

      const existing = await collection.findOne(filter);
      if (existing) {
        skipped++;
        continue;
      }

      await collection.insertOne({
        ...entry,
        updatedBy: SYSTEM_ACTOR_ID,
        updatedAt: now,
      });
      created++;
    }

    console.log(
      `[seed-003] System config: ${created} created, ${skipped} already existed.`,
    );
    console.log("[seed-003] System config seed complete.");
  },
};
