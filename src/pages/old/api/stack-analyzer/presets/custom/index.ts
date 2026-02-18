/**
 * GET /api/stack-analyzer/presets/custom – list custom (user-saved) presets.
 * POST /api/stack-analyzer/presets/custom – save a custom preset.
 * Mock implementation; replace with real backend.
 */
import type { APIRoute } from "astro";
import type { PresetDefinition } from "../../../../../lib/stack-analyzer-types.js";
import {
  getAllCustomPresets,
  saveCustomPreset,
} from "../../../../../lib/mock-storage.js";

export const prerender = false;

export const GET: APIRoute = async () => {
  const presets = getAllCustomPresets();
  return new Response(JSON.stringify(presets), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};

export const POST: APIRoute = async ({ request }) => {
  let preset: PresetDefinition;
  try {
    preset = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (!preset?.metadata?.preset_id || !preset?.metadata?.name) {
    return new Response(
      JSON.stringify({ error: "Missing preset_id or name in metadata" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }
  const saved = saveCustomPreset(preset);
  return new Response(JSON.stringify(saved), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
};
