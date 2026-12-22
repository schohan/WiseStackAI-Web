import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { getComplianceAccess, complianceFeatureResponse } from "../../../../../../lib/modules/compliance/compliance-access";
import { ComplianceService } from "../../../../../../lib/modules/compliance/compliance.service";
import { ComplianceValidationError } from "../../../../../../lib/modules/compliance/compliance.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

export async function GET({ params, request }: APIContext): Promise<Response> {
  const context = await authorize(params, request, "compliance.view");
  if (context instanceof Response) return context;
  if (!(await getComplianceAccess(context.db, context.orgId)).policiesEnabled) return complianceFeatureResponse();
  return Response.json({ policies: await new ComplianceService(context.db, context.orgId).listPolicies() });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const context = await authorize(params, request, "compliance.configure");
  if (context instanceof Response) return context;
  if (!(await getComplianceAccess(context.db, context.orgId)).policiesEnabled) return complianceFeatureResponse();
  try {
    const policy = await new ComplianceService(context.db, context.orgId).createPolicy(
      await request.json(),
      { actorId: new ObjectId(context.session.user.id), headers: request.headers },
    );
    return Response.json({ policy }, { status: 201 });
  } catch (error) {
    if (error instanceof ComplianceValidationError) {
      return Response.json({ error: error.message, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    logger.error({ err: error }, "request failed");
    return Response.json({ error: "Failed to create policy", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}

async function authorize(
  params: APIContext["params"],
  request: Request,
  permission: "compliance.view" | "compliance.configure",
) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, permission);
  if (grant instanceof Response) return grant;
  return { db, orgId, session };
}
