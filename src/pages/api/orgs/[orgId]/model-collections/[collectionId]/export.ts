import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requireAnyPermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { canAccessModelCollection } from "../../../../../../lib/features/model-collections/workflows/collections/collection-access";
import { COLLECTION_READ_PERMISSIONS } from "../../../../../../lib/features/model-collections/workflows/collections/collection-permissions";
import { ModelCollectionService } from "../../../../../../lib/features/model-collections/workflows/collections/model-collection.service";
import { ModelCollectionNotFoundError } from "../../../../../../lib/features/model-collections/workflows/collections/model-collection.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    COLLECTION_READ_PERMISSIONS,
  );
  if (permCheck instanceof Response) return permCheck;

  const collectionId = params.collectionId;
  if (!collectionId || !ObjectId.isValid(collectionId)) {
    return new Response(JSON.stringify({ error: "Invalid collection ID" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const currentUserOid = new ObjectId(session.user.id);
  const collectionOid = new ObjectId(collectionId);

  try {
    const service = new ModelCollectionService(db, orgId);
    const collection = await service.getCollection(collectionOid);
    if (!collection) {
      return new Response(JSON.stringify({ error: "Collection not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const superadminUserIds = await getSuperadminUserIds(db);
    const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));
    const createdBySuperadmin = superadminUserIds.some((id) =>
      id.equals(collection.createdBy),
    );
    if (!isSuperadmin && createdBySuperadmin) {
      return new Response(JSON.stringify({ error: "Collection not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (!canAccessModelCollection(collection, currentUserOid)) {
      return new Response(JSON.stringify({ error: "Collection not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload = await service.buildExportPayload(collectionOid);
    const filename = `${payload.name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "collection"}.json`;

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    if (err instanceof ModelCollectionNotFoundError) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    logger.error({ err }, "request failed");
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
