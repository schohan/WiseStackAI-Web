/**
 * GET /api/stack-analyzer/presets/:id – get preset by id.
 * Mock implementation; replace with real backend.
 */
import type { APIRoute } from "astro";
import { PRESET_BY_ID } from "../../../../lib/stack-analyzer-presets.js";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = params?.id;
  if (!id) {
    return new Response(JSON.stringify({ error: "Missing preset id" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const preset = PRESET_BY_ID[id] ?? null;
  if (!preset) {
    return new Response(JSON.stringify({ error: "Preset not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify(preset), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
