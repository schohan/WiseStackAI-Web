import type { APIRoute } from "astro";
import { timingSafeEqual } from "node:crypto";
import { getMongoDb } from "../../../lib/db-config";
import { runDueDriftScans } from "../../../lib/features/drift/workflows/watch/drift-scheduler";
import { reconcileStaleExecutionJobs } from "../../../lib/features/operations/reconcile-stale-jobs";
import { runDuePlatformJobs } from "../../../lib/modules/platform-jobs/platform-job-scheduler";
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
	const [drift, webhooks, jobs, staleJobs] = await Promise.all([
		runDueDriftScans(db),
		runDueWebhookDeliveries(db),
		runDuePlatformJobs(db),
		reconcileStaleExecutionJobs(db),
	]);
	return Response.json({ drift, webhooks, jobs, staleJobs });
};

function sameSecret(expected: string, supplied: string): boolean {
	const left = Buffer.from(expected);
	const right = Buffer.from(supplied);
	return left.length === right.length && timingSafeEqual(left, right);
}
