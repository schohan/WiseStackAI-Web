import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema";
import { parseTheme, THEME_STORAGE_KEY, type ThemeChoice } from "../../../lib/theme";

export const prerender = false;

function json(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

export async function POST({ request, cookies }: APIContext): Promise<Response> {
	const session = await requireAuth(request);
	if (session instanceof Response) return session;

	let body: { theme?: unknown };
	try {
		body = await request.json();
	} catch {
		return json({ error: "Invalid JSON" }, 400);
	}

	const theme: ThemeChoice | null = parseTheme(body.theme);
	if (!theme) {
		return json({ error: "Theme must be system, light, or dark" }, 400);
	}

	const db = getMongoDb();
	const now = new Date();
	await db.collection(AUTH_COLLECTIONS.users).updateOne(
		{ _id: new ObjectId(session.user.id) },
		{ $set: { theme, updatedAt: now } },
	);

	cookies.set(THEME_STORAGE_KEY, theme, {
		path: "/",
		maxAge: 60 * 60 * 24 * 365,
		sameSite: "lax",
		httpOnly: false,
		secure: import.meta.env.PROD,
	});

	return json({ theme });
}
