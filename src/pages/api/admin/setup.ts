import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth, requireSuperadmin, logAudit } from "../../../lib/middleware";
import { createAuditEntry } from "../../../lib/modules/audit/audit.helper";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema";
import {
  runAllMigrations,
  runAllSeeds,
} from "../../../lib/modules/admin/admin.service";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ request }: APIContext): Promise<Response> {
  const db = getMongoDb();

  const userCount = await db
    .collection(AUTH_COLLECTIONS.users)
    .countDocuments();
  const isBootstrap = userCount === 0;

  let actorUserId: ObjectId | null = null;

  if (!isBootstrap) {
    const session = await requireAuth(request);
    if (session instanceof Response) return session;

    const superadminCheck = await requireSuperadmin(db, session.user.id);
    if (superadminCheck instanceof Response) return superadminCheck;

    actorUserId = new ObjectId(session.user.id);
  }

  try {
    const migrationResult = await runAllMigrations(db);
    const seedResult = await runAllSeeds(db);

    const result = {
      migrations: migrationResult,
      seeds: seedResult,
      bootstrap: isBootstrap,
    };

    await logAudit(
      db,
      createAuditEntry({
        organizationId: null,
        actor: {
          userId: actorUserId,
          type: isBootstrap ? "system" : "user",
        },
        action: "system.config_update",
        resourceType: "system",
        resourceId: null,
        after: result,
        headers: request.headers,
      }),
    );

    return jsonResponse(result, 200);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Setup failed", code: "SETUP_FAILED" }, 500);
  }
}
