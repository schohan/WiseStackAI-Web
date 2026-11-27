import type { APIContext } from "astro";
import { capabilityDocumentJson } from "../../lib/agent-access/capability-document";

export const prerender = false;

export function GET(_context: APIContext): Response {
  return new Response(capabilityDocumentJson(), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
