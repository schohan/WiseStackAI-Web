/**
 * In-memory mock storage for presets and analysis results.
 * Simulates a database for the mock API; persists for the lifetime of the server process.
 * Replace with real database when backend is available.
 */

import type { PresetDefinition, SavedAnalysisResult } from "./stack-analyzer-types.js";

// In-memory stores (reset on server restart)
const customPresets: Map<string, PresetDefinition> = new Map();
const savedResults: Map<string, SavedAnalysisResult> = new Map();

// --- Custom Presets ---

export function getAllCustomPresets(): PresetDefinition[] {
  return Array.from(customPresets.values());
}

export function getCustomPresetById(id: string): PresetDefinition | null {
  return customPresets.get(id) ?? null;
}

export function saveCustomPreset(preset: PresetDefinition): PresetDefinition {
  customPresets.set(preset.metadata.preset_id, preset);
  return preset;
}

export function deleteCustomPreset(id: string): boolean {
  return customPresets.delete(id);
}

// --- Saved Analysis Results ---

export function getAllSavedResults(): SavedAnalysisResult[] {
  return Array.from(savedResults.values()).sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
}

export function getSavedResultById(id: string): SavedAnalysisResult | null {
  return savedResults.get(id) ?? null;
}

export function saveAnalysisResult(result: SavedAnalysisResult): SavedAnalysisResult {
  savedResults.set(result.id, result);
  return result;
}

export function deleteAnalysisResult(id: string): boolean {
  return savedResults.delete(id);
}
