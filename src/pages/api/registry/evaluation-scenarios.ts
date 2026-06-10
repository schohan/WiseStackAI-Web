import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { EvaluationScenarioService } from "../../../lib/modules/evaluation-scenarios/evaluation-scenario.service";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * GET /api/registry/evaluation-scenarios
 *
 * Global, read-only scenario list for registry filtering (scenarios are not
 * org-scoped; this avoids requiring an org context on the registry pages).
 */
export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  try {
    const service = new EvaluationScenarioService(getMongoDb());
    const scenarios = await service.listScenarios();
    return jsonResponse({
      scenarios: scenarios.map((s) => ({
        id: s.id,
        title: s.title,
        category: s.category,
        recommended: s.recommended ?? false,
      })),
    });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
