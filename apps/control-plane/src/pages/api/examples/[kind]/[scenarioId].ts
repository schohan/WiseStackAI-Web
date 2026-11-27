import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { exampleErrorResponse, exampleJson } from "../../../../lib/features/examples/example-http";
import { ExampleShowcaseService } from "../../../../lib/features/examples/example-showcase.service";
import { requireAuth } from "../../../../lib/middleware";

export const prerender = false;

export async function GET({ request, params }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const kind = params.kind === "model-matches" ? "model-match"
    : params.kind === "evaluations" ? "evaluation" : params.kind;
  const scenarioId = params.scenarioId ?? "";
  if ((kind !== "evaluation" && kind !== "model-match") || !scenarioId) {
    return exampleJson({ error: "Unknown example", code: "EXAMPLE_NOT_READY" }, 404);
  }
  try {
    const example = await new ExampleShowcaseService(getMongoDb()).get(kind, scenarioId);
    return exampleJson({ example });
  } catch (err) {
    return exampleErrorResponse(err);
  }
}
