/**
 * GET /api/stack-analyzer/presets – list public presets.
 * Mock implementation; replace with real backend.
 */
import type { APIRoute } from "astro";
import { PUBLIC_PRESETS } from "../../../../lib/stack-analyzer-presets.js";

export const prerender = false;

export const GET: APIRoute = async () => {
  return new Response(JSON.stringify(PUBLIC_PRESETS), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
