import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import {
  PROVIDER_SOURCE_PRESETS_COLLECTION,
  type ProviderSourcePreset,
  type ProviderSourcePresetDocument,
} from "../../../../lib/features/model-ingestion/workflows/source-management/provider-source-preset";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const check = await requireSuperadmin(db, session.user.id);
  if (check instanceof Response) return check;

  try {
    const docs = await db.collection<ProviderSourcePresetDocument>(PROVIDER_SOURCE_PRESETS_COLLECTION)
      .find<{ preset: ProviderSourcePreset }>({}, { projection: { _id: 0, preset: 1 } })
      .sort({ position: 1, _id: 1 })
      .toArray();
    return Response.json({ presets: docs.map(({ preset }) => preset) });
  } catch (error) {
    logger.error({ err: error }, "[provider-source-presets] request failed");
    return Response.json({ error: "Could not load provider presets" }, { status: 500 });
  }
}
