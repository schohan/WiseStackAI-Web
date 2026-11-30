import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import { CaseFileService } from "../../../../../../lib/features/golden-datasets/workflows/case-files/case-files";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";

export const prerender = false;

/** Shows a case file (image or PDF) to members who can read datasets. */
export async function GET({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.read");
	if (permCheck instanceof Response) return permCheck;

	const file = await new CaseFileService(db, orgId).read(params.fileId ?? "");
	if (!file) return Response.json({ error: "File not found or no longer kept", code: "FILE_NOT_FOUND" }, { status: 404 });
	return new Response(new Uint8Array(file.data), {
		headers: {
			"Content-Type": file.mimeType,
			"Content-Disposition": `inline; filename="${file.name.replace(/"/g, "")}"`,
			"Cache-Control": "private, max-age=300",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
