/**
 * POST /api/stack-analyzer/analyze – run filter against catalog, return ranked explainable matches.
 * Body: AIStackFilter. Response: ExplainableMatch[].
 * Mock implementation using in-memory catalog and evaluation; replace with real backend.
 */
import type { APIRoute } from "astro";
import { runMockEvaluation } from "../../../../lib/stack-analyzer-mock.js";
import type { AIStackFilter } from "../../../../lib/stack-analyzer-types.js";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }
  let filter: AIStackFilter;
  try {
    const raw = await request.json();
    filter = raw as AIStackFilter;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const results = runMockEvaluation(filter ?? {});
  return new Response(JSON.stringify(results), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
