import type { APIContext } from "astro";
import { requireAuth } from "../../../lib/middleware";
import { SAMPLE_DATASET_CATALOG } from "../../../lib/features/golden-datasets/workflows/datasets/sample-catalog";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  return jsonResponse({ catalog: SAMPLE_DATASET_CATALOG });
}
