import type { APIRoute } from "astro";
import { timingSafeEqual } from "node:crypto";
import { getMongoDb } from "../../../lib/db-config";
import { runDueDriftScans } from "../../../lib/modules/drift/drift-scheduler";
import { runDueWebhookDeliveries } from "../../../lib/modules/webhook/webhook.service";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const configured = import.meta.env.MAINTENANCE_WORKER_SECRET ??
		process.env.MAINTENANCE_WORKER_SECRET;
	const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
	if (!configured || !supplied || !sameSecret(configured, supplied)) {
		return Response.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
	}
	const db = getMongoDb();
	const [drift, webhooks] = await Promise.all([
		runDueDriftScans(db),
		runDueWebhookDeliveries(db),
	]);
	return Response.json({ drift, webhooks });
};

function sameSecret(expected: string, supplied: string): boolean {
	const left = Buffer.from(expected);
	const right = Buffer.from(supplied);
	return left.length === right.length && timingSafeEqual(left, right);
}
