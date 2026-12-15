import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { exampleErrorResponse, exampleJson } from "../../../../../lib/features/examples/example-http";
import { ExampleShowcaseService } from "../../../../../lib/features/examples/example-showcase.service";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";

export const prerender = false;

/** One example for superadmin review: setup, results and error, whatever its status. */
export async function GET({ request, params }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  const kind = params.kind === "model-matches" ? "model-match"
    : params.kind === "benchmarks" ? "benchmark" : params.kind;
  const scenarioId = params.scenarioId ?? "";
  if ((kind !== "benchmark" && kind !== "model-match") || !scenarioId) {
    return exampleJson({ error: "Unknown example", code: "EXAMPLE_NOT_READY" }, 404);
  }
  try {
    const example = await new ExampleShowcaseService(db).inspect(kind, scenarioId);
    return exampleJson({ example });
  } catch (err) {
    return exampleErrorResponse(err);
  }
}
