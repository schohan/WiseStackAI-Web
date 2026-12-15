import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import {
  DISCOVERY_CONFIG_KEY,
  discoveryCategoriesSchema,
  loadDiscoveryCategories,
} from "../../../../lib/features/model-registry/workflows/catalog/discovery-config";
import {
  DEFAULT_DISCOVERY_CATEGORIES,
  matchingDiscoveryRules,
  type DiscoveryCategory,
} from "../../../../lib/features/model-registry/workflows/catalog/discovery-categories";
import { InferenceRegistryService } from "../../../../lib/features/model-registry/workflows/catalog/inference-registry.service";
import { SystemConfigService } from "../../../../lib/modules/system-config/system-config.service";

export const prerender = false;

async function authorize(request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const check = await requireSuperadmin(db, session.user.id);
  if (check instanceof Response) return check;
  return { db, session };
}

export async function GET({ request }: APIContext) {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;

  const [categories, { rows }] = await Promise.all([
    loadDiscoveryCategories(auth.db),
    new InferenceRegistryService(auth.db).matchInferenceRegistry({}),
  ]);
  const capabilities = new Set(rows.flatMap((row) => row.discoveryCapabilities ?? []));
  for (const category of [...DEFAULT_DISCOVERY_CATEGORIES, ...categories]) {
    for (const task of category.tasks) {
      for (const rule of task.rules) {
        for (const label of rule) capabilities.add(label);
      }
    }
  }
  return Response.json({ categories, capabilities: [...capabilities].sort((a, b) => a.localeCompare(b)) });
}

async function update({ request }: APIContext, preview: boolean) {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;

  const parsed = discoveryCategoriesSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: `${issue.path.join(".") || "Categories"} — ${issue.message}` }, { status: 400 });
  }
  const categories = parsed.data;

  if (!preview) {
    await new SystemConfigService(auth.db).setConfig({
      key: DISCOVERY_CONFIG_KEY,
      value: categories,
      valueType: "json",
      scope: "global",
      description: "Model discovery categories and capability rules",
    }, { actorId: new ObjectId(auth.session.user.id), headers: request.headers });
    return Response.json({ categories });
  }

  const [saved, { rows }] = await Promise.all([
    loadDiscoveryCategories(auth.db),
    new InferenceRegistryService(auth.db).matchInferenceRegistry({}),
  ]);
  const oldById = new Map(saved.map((category) => [category.id, category]));
  const newById = new Map(categories.map((category) => [category.id, category]));
  const ids = new Set([...newById.keys(), ...oldById.keys()]);
  function matches(category: DiscoveryCategory | undefined) {
    if (!category) return [];
    return rows.flatMap((row) => {
      const reasons = matchingDiscoveryRules(category.tasks, row.discoveryCapabilities ?? []);
      return reasons.length ? [{ id: row.inferenceId, name: row.name, reasons }] : [];
    });
  }
  const previews = [...ids].map((id) => {
    const before = oldById.get(id);
    const after = newById.get(id);
    const proposed = matches(after);
    const live = matches(before?.published ? before : undefined);
    const liveIds = new Set(live.map((model) => model.id));
    const proposedIds = new Set(after?.published ? proposed.map((model) => model.id) : []);
    const added = proposed.filter((model) => proposedIds.has(model.id) && !liveIds.has(model.id));
    const removed = live.filter((model) => !proposedIds.has(model.id));
    const summarize = ({ id, name }: { id: string; name: string }) => ({ id, name });
    return {
      id,
      label: after?.label ?? before?.label,
      total: proposed.length,
      models: proposed.slice(0, 20),
      added: added.length,
      removed: removed.length,
      addedModels: added.slice(0, 20).map(summarize),
      removedModels: removed.slice(0, 20).map(summarize),
    };
  });
  return Response.json({ previews });
}

export const POST = (ctx: APIContext) => update(ctx, true);
export const PUT = (ctx: APIContext) => update(ctx, false);
