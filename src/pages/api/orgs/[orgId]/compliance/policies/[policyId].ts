import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { getComplianceAccess, complianceFeatureResponse } from "../../../../../../lib/modules/compliance/compliance-access";
import { ComplianceService } from "../../../../../../lib/modules/compliance/compliance.service";
import {
  CompliancePolicyNotFoundError,
  ComplianceValidationError,
} from "../../../../../../lib/modules/compliance/compliance.schema";

export const prerender = false;

export async function GET(context: APIContext): Promise<Response> {
  const authorized = await authorize(context, "compliance.view");
  if (authorized instanceof Response) return authorized;
  const policy = await new ComplianceService(authorized.db, authorized.orgId)
    .getPolicy(authorized.policyId);
  return policy
    ? Response.json({ policy })
    : Response.json({ error: "Policy not found", code: "NOT_FOUND" }, { status: 404 });
}

export async function PUT(context: APIContext): Promise<Response> {
  const authorized = await authorize(context, "compliance.configure");
  if (authorized instanceof Response) return authorized;
  try {
    const policy = await new ComplianceService(authorized.db, authorized.orgId).updatePolicy(
      authorized.policyId,
      await context.request.json(),
      { actorId: new ObjectId(authorized.session.user.id), headers: context.request.headers },
    );
    return Response.json({ policy });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(context: APIContext): Promise<Response> {
  const authorized = await authorize(context, "compliance.configure");
  if (authorized instanceof Response) return authorized;
  try {
    await new ComplianceService(authorized.db, authorized.orgId).deletePolicy(
      authorized.policyId,
      { actorId: new ObjectId(authorized.session.user.id), headers: context.request.headers },
    );
    return new Response(null, { status: 204 });
  } catch (error) {
    return handleError(error);
  }
}

async function authorize(
  { params, request }: APIContext,
  permission: "compliance.view" | "compliance.configure",
) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, permission);
  if (grant instanceof Response) return grant;
  if (!(await getComplianceAccess(db, orgId)).policiesEnabled) return complianceFeatureResponse();
  if (!params.policyId || !ObjectId.isValid(params.policyId)) {
    return Response.json({ error: "Invalid policy ID", code: "VALIDATION_ERROR" }, { status: 400 });
  }
  return { db, orgId, session, policyId: new ObjectId(params.policyId) };
}

function handleError(error: unknown): Response {
  if (error instanceof CompliancePolicyNotFoundError) {
    return Response.json({ error: error.message, code: "NOT_FOUND" }, { status: 404 });
  }
  if (error instanceof ComplianceValidationError) {
    return Response.json({ error: error.message, code: "VALIDATION_ERROR" }, { status: 400 });
  }
  return Response.json({ error: "Compliance policy request failed", code: "INTERNAL_ERROR" }, { status: 500 });
}
