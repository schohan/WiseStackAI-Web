import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { exampleErrorResponse, exampleJson } from "../../../lib/features/examples/example-http";
import { ExampleShowcaseService } from "../../../lib/features/examples/example-showcase.service";
import { requireAuth } from "../../../lib/middleware";

export const prerender = false;

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  try {
    const examples = await new ExampleShowcaseService(getMongoDb()).list();
    return exampleJson({ examples });
  } catch (err) {
    return exampleErrorResponse(err);
  }
}
