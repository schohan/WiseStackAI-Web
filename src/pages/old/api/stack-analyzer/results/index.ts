/**
 * GET /api/stack-analyzer/results – list saved analysis results.
 * POST /api/stack-analyzer/results – save an analysis result.
 * Mock implementation; replace with real backend.
 */
import type { APIRoute } from "astro";
import type { SavedAnalysisResult } from "../../../../lib/stack-analyzer-types.js";
import {
  getAllSavedResults,
  saveAnalysisResult,
} from "../../../../lib/mock-storage.js";

export const prerender = false;

export const GET: APIRoute = async () => {
  const results = getAllSavedResults();
  return new Response(JSON.stringify(results), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};

export const POST: APIRoute = async ({ request }) => {
  let body: Partial<SavedAnalysisResult>;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (!body.name || !body.filter || !body.results) {
    return new Response(
      JSON.stringify({ error: "Missing name, filter, or results" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }
  const now = new Date().toISOString();
  const result: SavedAnalysisResult = {
    id: body.id ?? crypto.randomUUID(),
    name: body.name,
    description: body.description,
    filter: body.filter,
    results: body.results,
    created_at: body.created_at ?? now,
    updated_at: now,
  };
  const saved = saveAnalysisResult(result);
  return new Response(JSON.stringify(saved), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
};
