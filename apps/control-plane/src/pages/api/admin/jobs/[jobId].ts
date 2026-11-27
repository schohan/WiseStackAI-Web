import type { APIContext } from "astro";
import { authorizeJobs, platformJobErrorResponse } from "./index";

export const prerender = false;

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
  try {
    const { PlatformJobService } = await import("../../../../lib/modules/platform-jobs/platform-job.service");
    const job = await new PlatformJobService(auth.db).get(jobId);
    return jsonResponse({ job });
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}

export async function PATCH({ request, params }: APIContext): Promise<Response> {
  const auth = await authorizeJobs(request);
  if (auth instanceof Response) return auth;
  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing job id", code: "VALIDATION_ERROR" }, 400);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  try {
    const { PlatformJobService } = await import("../../../../lib/modules/platform-jobs/platform-job.service");
    const job = await new PlatformJobService(auth.db).update(jobId, body, {
      headers: auth.headers,
      actorId: auth.actorId,
    });
    return jsonResponse({ job });
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}

export async function DELETE({ request, params }: APIContext): Promise<Response> {
  const auth = await authorizeJobs(request);
  if (auth instanceof Response) return auth;
  const jobId = params.jobId;
  if (!jobId) return jsonResponse({ error: "Missing job id", code: "VALIDATION_ERROR" }, 400);
  try {
    const { PlatformJobService } = await import("../../../../lib/modules/platform-jobs/platform-job.service");
    await new PlatformJobService(auth.db).remove(jobId, {
      headers: auth.headers,
      actorId: auth.actorId,
    });
    return jsonResponse({ deleted: true });
  } catch (err) {
    return platformJobErrorResponse(err);
  }
}
