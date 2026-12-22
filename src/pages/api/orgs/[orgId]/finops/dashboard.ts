import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { PortfolioPlanningService } from "../../../../../lib/features/finops/workflows/portfolio/portfolio-planning.service";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permission = await requirePermission(
    db,
    session.user.id,
    orgId,
    "billing.view",
  );
  if (permission instanceof Response) return permission;
  if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableTcoDashboard"))) {
    return Response.json({ error: "FinOps planning is not enabled", code: "FEATURE_DISABLED" }, { status: 403 });
  }

  try {
    const dashboard = await new PortfolioPlanningService(
      db,
      orgId,
    ).getDashboard();
    return Response.json(dashboard);
  } catch (err) {
    logger.error({ err }, "request failed");
    return Response.json(
      { error: "Failed to load planning dashboard", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
