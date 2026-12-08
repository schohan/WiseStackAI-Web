import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { exampleErrorResponse, exampleJson } from "../../../../lib/features/examples/example-http";
import { ExampleShowcaseService } from "../../../../lib/features/examples/example-showcase.service";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";

export const prerender = false;

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  // Body is optional: `{ keys: ["benchmark:…"] }` regenerates those examples.
  const body = (await request.json().catch(() => ({}))) as { keys?: unknown };
  const keys = Array.isArray(body.keys) && body.keys.every((key) => typeof key === "string")
    ? (body.keys as string[])
    : undefined;
  try {
    const examples = await new ExampleShowcaseService(db).generate(
      { actorId: new ObjectId(session.user.id), headers: request.headers },
      keys ? { keys } : {},
    );
    return exampleJson({ examples });
  } catch (err) {
    return exampleErrorResponse(err);
  }
}
