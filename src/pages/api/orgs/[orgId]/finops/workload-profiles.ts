import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  type UpsertWorkloadProfileInput,
  WorkloadProfileValidationError,
} from "../../../../../lib/features/finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../../../../lib/features/finops/workflows/portfolio/workload-profile.service";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const context = await requestContext(params, request, "project.read");
  if (context instanceof Response) return context;

  const url = new URL(request.url);
  try {
    const service = new WorkloadProfileService(context.db, context.orgId);
    const projectId = url.searchParams.get("projectId") ?? undefined;
    const [profile, measuredTokens, canUpdate] = await Promise.all([
      service.getEffective({ teamId: url.searchParams.get("teamId") ?? undefined, projectId }),
      projectId ? service.getMeasuredTokens(projectId) : null,
      requirePermission(context.db, context.userId, context.orgId, "project.update"),
    ]);
    return jsonResponse({ profile, measuredTokens, canEdit: !(canUpdate instanceof Response) });
  } catch (error) {
    return handleError(error);
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  let body: UpsertWorkloadProfileInput;
  try {
    body = (await request.json()) as UpsertWorkloadProfileInput;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  if (!["organization", "team", "project"].includes(body?.scope)) {
    return jsonResponse(
      { error: "scope must be organization, team, or project", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const permission = body.scope === "project" ? "project.update" : "team.manage";
  const context = await requestContext(params, request, permission);
  if (context instanceof Response) return context;

  try {
    const service = new WorkloadProfileService(context.db, context.orgId);
    const profile = await service.upsert(
      body,
      new ObjectId(context.userId),
    );
    return jsonResponse({ profile });
  } catch (error) {
    return handleError(error);
  }
}

async function requestContext(
  params: APIContext["params"],
  request: Request,
  permission: "project.read" | "project.update" | "team.manage",
): Promise<
  | { db: ReturnType<typeof getMongoDb>; orgId: ObjectId; userId: string }
  | Response
> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const allowed = await requirePermission(
    db,
    session.user.id,
    orgId,
    permission,
  );
  if (allowed instanceof Response) return allowed;
  if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableTcoDashboard"))) {
    return jsonResponse({ error: "FinOps planning is not enabled", code: "FEATURE_DISABLED" }, 403);
  }
  return { db, orgId, userId: session.user.id };
}

function handleError(error: unknown): Response {
  if (error instanceof WorkloadProfileValidationError) {
    return jsonResponse(
      { error: error.message, code: "VALIDATION_ERROR" },
      400,
    );
  }
  logger.error({ err: error }, "[finops/workload-profiles] request failed");
  return jsonResponse(
    { error: "Internal server error", code: "INTERNAL_ERROR" },
    500,
  );
}
