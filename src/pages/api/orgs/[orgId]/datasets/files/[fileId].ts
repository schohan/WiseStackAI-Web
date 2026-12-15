import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { CaseFileService } from "../../../../../../lib/features/golden-datasets/workflows/case-files/case-files";
import { canReadCaseFile } from "../../../../../../lib/features/golden-datasets/workflows/case-files/case-file-access";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";

export const prerender = false;

/**
 * Shows a case file (image or PDF) to members who can read datasets and can see a project
 * that uses it (or who uploaded it). Hidden files look missing.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.read");
	if (permCheck instanceof Response) return permCheck;

	const notFound = () =>
		Response.json({ error: "File not found or no longer kept", code: "FILE_NOT_FOUND" }, { status: 404 });
	const service = new CaseFileService(db, orgId);
	const stored = await service.find(params.fileId ?? "");
	if (!stored || !(await canReadCaseFile(db, orgId, new ObjectId(session.user.id), stored))) return notFound();
	const file = await service.read(stored._id.toString());
	if (!file) return notFound();
	return new Response(new Uint8Array(file.data), {
		headers: {
			"Content-Type": file.mimeType,
			"Content-Disposition": `inline; filename="${file.name.replace(/"/g, "")}"`,
			"Cache-Control": "private, max-age=300",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
