import type { APIContext } from "astro";
import { listRegistryRefreshJobsForAdmin } from "../../../../../lib/modules/admin/ops.service";
import { authorizeJobs, platformJobErrorResponse } from "../index";

export const prerender = false;

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request, params }: APIContext): Promise<Response> {
  const auth = await authorizeJobs(request);
  if (auth instanceof Response) return auth;
  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing job id", code: "VALIDATION_ERROR" }, 400);

  const url = new URL(request.url);
  const limit = Math.min(
    Math.max(1, parseInt(url.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
    MAX_LIMIT,
  );
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);
  const status = url.searchParams.get("status") ?? undefined;

  try {
    const { PlatformJobService } = await import("../../../../../lib/modules/platform-jobs/platform-job.service");
    await new PlatformJobService(auth.db).get(jobId);
    const { jobs, total } = await listRegistryRefreshJobsForAdmin(auth.db, {
      limit,
      offset,
      status,
      platformJobId: jobId,
    });
    return jsonResponse({ runs: jobs, total });
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}
