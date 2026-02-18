/**
 * GET /api/stack-analyzer/presets/custom/:id – get a custom preset by id.
 * DELETE /api/stack-analyzer/presets/custom/:id – delete a custom preset.
 * Mock implementation; replace with real backend.
 */
import type { APIRoute } from "astro";
import {
  getCustomPresetById,
  deleteCustomPreset,
} from "../../../../../lib/mock-storage.js";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = params?.id;
  if (!id) {
    return new Response(JSON.stringify({ error: "Missing preset id" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const preset = getCustomPresetById(id);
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

export const DELETE: APIRoute = async ({ params }) => {
  const id = params?.id;
  if (!id) {
    return new Response(JSON.stringify({ error: "Missing preset id" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const deleted = deleteCustomPreset(id);
  if (!deleted) {
    return new Response(JSON.stringify({ error: "Preset not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};
