import type { Db } from "mongodb";
import { z } from "zod";
import { SystemConfigService } from "../../../../modules/system-config/system-config.service";
import { DEFAULT_DISCOVERY_CATEGORIES } from "./discovery-categories";

export const DISCOVERY_CONFIG_KEY = "modelDiscoveryCategories";

const id = z.string().regex(/^[a-z0-9-]+$/).max(80);
const label = z.string().trim().min(1).max(100);

export const discoveryCategoriesSchema = z.array(z.object({
  id,
  label,
  description: z.string().trim().max(300),
  published: z.boolean(),
  tasks: z.array(z.object({
    id,
    label,
    rules: z.array(z.array(label).min(1).max(12)).min(1).max(24),
  })).min(1).max(24).refine((tasks) => new Set(tasks.map((task) => task.id)).size === tasks.length, {
    message: "Task IDs must be unique within each category.",
  }),
})).max(32).refine((categories) => new Set(categories.map((category) => category.id)).size === categories.length, {
  message: "Category IDs must be unique.",
});

export async function loadDiscoveryCategories(db: Db) {
  const value = await new SystemConfigService(db).getConfig(DISCOVERY_CONFIG_KEY, "global");
  return value === null ? DEFAULT_DISCOVERY_CATEGORIES : discoveryCategoriesSchema.parse(value);
}

export async function loadPublishedDiscoveryCategories(db: Db) {
  return (await loadDiscoveryCategories(db)).filter((category) => category.published);
}
