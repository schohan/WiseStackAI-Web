import type { APIContext } from "astro";
import { handleA2aRequest } from "../../lib/a2a/tasks";

export const prerender = false;

export async function POST(context: APIContext): Promise<Response> {
  return handleA2aRequest(context.request);
}
