import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { loadPublishedDiscoveryCategories } from "../../../lib/features/model-registry/workflows/catalog/discovery-config";

export const prerender = false;

export async function GET({ request }: APIContext) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  return Response.json({ categories: await loadPublishedDiscoveryCategories(getMongoDb()) });
}
