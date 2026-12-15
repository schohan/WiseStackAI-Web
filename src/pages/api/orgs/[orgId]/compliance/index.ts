import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { getComplianceAccess, complianceFeatureResponse } from "../../../../../lib/modules/compliance/compliance-access";
import { ComplianceService } from "../../../../../lib/modules/compliance/compliance.service";

export const prerender = false;

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const grant = await requirePermission(db, session.user.id, orgId, "compliance.view");
  if (grant instanceof Response) return grant;
  if (!(await getComplianceAccess(db, orgId)).dashboardEnabled) return complianceFeatureResponse();
  return Response.json(await new ComplianceService(db, orgId).getPosture());
}
