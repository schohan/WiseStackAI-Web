import type { APIRoute } from "astro";
import { auth, fileStorage } from "../../../lib/config";
import { getFileStorageProvider } from "../../../lib/modules/file-storage";
import { verifyFileToken } from "../../../lib/modules/file-storage/signed-file-token";

export const prerender = false;

/**
 * Serves a file from the local data folder to whoever holds a signed, unexpired link — the
 * execution plane downloading case images. S3 deployments hand out presigned S3 URLs instead,
 * so this route answers 404 there.
 */
export const GET: APIRoute = async ({ params }) => {
	if (fileStorage.provider !== "local") return new Response(null, { status: 404 });
	const claims = verifyFileToken(params.token ?? "", fileStorage.signingSecret ?? auth.secret);
	if (!claims) return Response.json({ error: "Link is invalid or expired", code: "INVALID_FILE_LINK" }, { status: 403 });
	try {
		const data = await getFileStorageProvider().read({
			storageProvider: "local",
			storageKey: claims.storageKey,
			mimeType: claims.mimeType,
			originalName: "",
			sizeBytes: 0,
		});
		return new Response(new Uint8Array(data), {
			status: 200,
			headers: {
				"Content-Type": claims.mimeType,
				"Content-Length": String(data.length),
				"Cache-Control": "private, no-store",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch {
		return Response.json({ error: "File not found", code: "FILE_NOT_FOUND" }, { status: 404 });
	}
};
