import type { APIContext } from "astro";
import { requireAuth } from "../../../lib/middleware";
import {
  getCatalogEntry,
  isValidSampleId,
  loadSamplePreview,
} from "../../../lib/features/golden-datasets/workflows/datasets/sample-catalog";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const sampleId = params.sampleId;
  if (!sampleId || !isValidSampleId(sampleId)) {
    return jsonResponse(
      { error: "Unknown sample dataset", code: "UNKNOWN_SAMPLE" },
      404,
    );
  }

  const entry = getCatalogEntry(sampleId);
  if (!entry) {
    return jsonResponse(
      { error: "Unknown sample dataset", code: "UNKNOWN_SAMPLE" },
      404,
    );
  }

  try {
    const preview = await loadSamplePreview(sampleId, 5);
    return jsonResponse({ entry, preview });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Failed to load sample", code: "SAMPLE_LOAD_ERROR" },
      500,
    );
  }
}
