import type { APIContext } from "astro";
import { authorizeJobs, platformJobErrorResponse } from "../index";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ request, params }: APIContext): Promise<Response> {
  const auth = await authorizeJobs(request);
  if (auth instanceof Response) return auth;
  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing job id", code: "VALIDATION_ERROR" }, 400);

  try {
    const { PlatformJobService } = await import("../../../../../lib/modules/platform-jobs/platform-job.service");
    const run = await new PlatformJobService(auth.db).runNow(jobId, {
      headers: auth.headers,
      actorId: auth.actorId,
    });
    return jsonResponse({
      run: {
        id: run._id.toString(),
        status: run.status,
        trigger: run.trigger,
        createdAt: run.createdAt.toISOString(),
      },
    }, 201);
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}
