import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
	requireAuth,
	requirePermission,
	resolveTenantContext,
} from "../../../../../lib/middleware";
import { getPermissionsForUserInOrg } from "../../../../../lib/middleware/rbac";
import { getDriftAccess } from "../../../../../lib/features/drift/workflows/watch/drift-access";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

export async function GET({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;

	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;

	const permCheck = await requirePermission(
		db,
		session.user.id,
		orgId,
		"project.read",
	);
	if (permCheck instanceof Response) return permCheck;

	const permissionKeys = await getPermissionsForUserInOrg(
		db,
		session.user.id,
		orgId,
	);
	const access = await getDriftAccess(db, orgId, { permissionKeys, userId: new ObjectId(session.user.id) });
	return jsonResponse(access);
}
