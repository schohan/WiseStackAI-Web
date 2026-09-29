import type { APIContext } from "astro";
import { agentCard } from "../../lib/agent-access/capability-document";

export const prerender = false;

export function GET(context: APIContext): Response {
  return new Response(JSON.stringify(agentCard(context.url.origin)), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
