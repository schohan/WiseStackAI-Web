import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { fileStorage } from "../../../../../../lib/config";
import { getMongoDb } from "../../../../../../lib/db-config";
import { CaseFileError, CaseFileService } from "../../../../../../lib/features/golden-datasets/workflows/case-files/case-files";
import { requireAuth, requirePermission, resolveTeamIdForRequest, resolveTenantContext } from "../../../../../../lib/middleware";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

/** Upload one image or PDF to attach to a test case or a Quick Compare. */
export async function POST({ params, request }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;
	const db = getMongoDb();
	const orgId = await resolveTenantContext(db, params, session);
	if (orgId instanceof Response) return orgId;
	const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.create");
	if (permCheck instanceof Response) return permCheck;

	let formData: FormData;
	try {
		formData = await request.formData();
	} catch {
		return Response.json({ error: "Expected multipart/form-data", code: "INVALID_BODY" }, { status: 400 });
	}
	const file = formData.get("file");
	if (!(file instanceof File)) {
		return Response.json({ error: "file field is required", code: "VALIDATION_ERROR" }, { status: 400 });
	}
	if (file.size > fileStorage.maxFileSizeBytes) {
		return Response.json(
			{ error: `Files can be up to ${Math.round(fileStorage.maxFileSizeBytes / 1024 / 1024)} MB`, code: "FILE_TOO_LARGE" },
			{ status: 400 },
		);
	}
	const teamId = await resolveTeamIdForRequest(
		db,
		request,
		orgId,
		session.user.id,
		typeof formData.get("teamId") === "string" ? (formData.get("teamId") as string) : null,
	);
	if (teamId instanceof Response) return teamId;

	try {
		const stored = await new CaseFileService(db, orgId).upload(
			{ teamId, fileName: file.name, data: Buffer.from(await file.arrayBuffer()) },
			{ actorId: new ObjectId(session.user.id), headers: request.headers },
		);
		return Response.json(stored, { status: 201 });
	} catch (err) {
		if (err instanceof CaseFileError) return Response.json({ error: err.message, code: "UNSUPPORTED_FILE" }, { status: 400 });
		logger.error({ err }, "request failed");
		return Response.json({ error: "Internal server error", code: "INTERNAL_ERROR" }, { status: 500 });
	}
}
