import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  CostGuardrailService,
} from "../../../../../lib/features/finops/workflows/portfolio/cost-guardrail.service";
import {
  CostGuardrailValidationError,
  type UpsertCostGuardrailPolicyInput,
} from "../../../../../lib/features/finops/workflows/portfolio/cost-guardrail.schema";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const context = await authorize(params, request, "billing.view");
  if (context instanceof Response) return context;
  const service = new CostGuardrailService(context.db, context.orgId);
  if (url.searchParams.get("include") === "overrides") {
    const manage = await requirePermission(
      context.db,
      context.session.user.id,
      context.orgId,
      "billing.manage",
    );
    if (manage instanceof Response) return manage;
    return Response.json({
      policies: await service.list(),
      overrides: await service.listOverrides(),
    });
  }
  return Response.json({ policies: await service.list() });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const context = await authorize(params, request, "billing.manage");
  if (context instanceof Response) return context;
  let body: UpsertCostGuardrailPolicyInput;
  try {
    body = (await request.json()) as UpsertCostGuardrailPolicyInput;
  } catch {
    return Response.json(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      { status: 400 },
    );
  }
  try {
    const policy = await new CostGuardrailService(
      context.db,
      context.orgId,
    ).upsert(body, {
      headers: request.headers,
      actorId: new ObjectId(context.session.user.id),
    });
    return Response.json({ policy });
  } catch (error) {
    if (error instanceof CostGuardrailValidationError) {
      return Response.json(
        { error: error.message, code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    logger.error({ err: error }, "request failed");
    return Response.json(
      { error: "Failed to save cost guardrail", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}

async function authorize(
  params: APIContext["params"],
  request: Request,
  permissionKey: "billing.view" | "billing.manage",
) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permission = await requirePermission(
    db,
    session.user.id,
    orgId,
    permissionKey,
  );
  if (permission instanceof Response) return permission;
  if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableCostGuardrails"))) {
    return Response.json({ error: "Cost guardrails are not enabled", code: "FEATURE_DISABLED" }, { status: 403 });
  }
  return { db, orgId, session };
}
