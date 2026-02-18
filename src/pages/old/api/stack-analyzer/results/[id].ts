/**
 * GET /api/stack-analyzer/results/:id – get a saved analysis result by id.
 * DELETE /api/stack-analyzer/results/:id – delete a saved analysis result.
 * Mock implementation; replace with real backend.
 */
import type { APIRoute } from "astro";
import {
  getSavedResultById,
  deleteAnalysisResult,
} from "../../../../lib/mock-storage.js";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = params?.id;
  if (!id) {
    return new Response(JSON.stringify({ error: "Missing result id" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const result = getSavedResultById(id);
  if (!result) {
    return new Response(JSON.stringify({ error: "Result not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = params?.id;
  if (!id) {
    return new Response(JSON.stringify({ error: "Missing result id" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const deleted = deleteAnalysisResult(id);
  if (!deleted) {
    return new Response(JSON.stringify({ error: "Result not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
