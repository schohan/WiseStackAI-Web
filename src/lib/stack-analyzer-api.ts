/**
 * Stack Analyzer API client.
 * Calls mock API endpoints; swap baseUrl or implementation when real backend is available.
 */

import type {
  AIStackFilter,
  PresetDefinition,
  ExplainableMatch,
  CatalogResponse,
  SavedAnalysisResult,
} from "./stack-analyzer-types.js";

const DEFAULT_BASE = typeof window !== "undefined" ? "" : "http://localhost:4321";

function getBase(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return DEFAULT_BASE;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    let message = res.statusText;
    try {
      const data = JSON.parse(text);
      message = data?.error ?? data?.message ?? message;
    } catch {
      if (text) message = text;
    }
    throw new Error(message);
  }
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

/**
 * Fetch all public presets.
 */
export async function getPresets(): Promise<PresetDefinition[]> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/presets`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<PresetDefinition[]>(res);
}

/**
 * Fetch a single preset by id.
 */
export async function getPresetById(id: string): Promise<PresetDefinition | null> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/presets/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  return handleResponse<PresetDefinition>(res);
}

/**
 * Fetch provider and model catalog.
 */
export async function getCatalog(): Promise<CatalogResponse> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/catalog`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<CatalogResponse>(res);
}

/**
 * Run analysis with the given filter; returns ranked explainable matches.
 */
export async function analyze(filter: AIStackFilter): Promise<ExplainableMatch[]> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(filter ?? {}),
  });
  return handleResponse<ExplainableMatch[]>(res);
}

// --- Custom Presets (user-saved) ---

/**
 * Fetch all custom (user-saved) presets.
 */
export async function getCustomPresets(): Promise<PresetDefinition[]> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/presets/custom`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<PresetDefinition[]>(res);
}

/**
 * Fetch a single custom preset by id.
 */
export async function getCustomPresetById(id: string): Promise<PresetDefinition | null> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/presets/custom/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  return handleResponse<PresetDefinition>(res);
}

/**
 * Save a custom preset (create or update).
 */
export async function saveCustomPreset(preset: PresetDefinition): Promise<PresetDefinition> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/presets/custom`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(preset),
  });
  return handleResponse<PresetDefinition>(res);
}

/**
 * Delete a custom preset by id.
 */
export async function deleteCustomPreset(id: string): Promise<void> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/presets/custom/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  await handleResponse<{ success: boolean }>(res);
}

// --- Saved Analysis Results ---

/**
 * Fetch all saved analysis results.
 */
export async function getSavedResults(): Promise<SavedAnalysisResult[]> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/results`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<SavedAnalysisResult[]>(res);
}

/**
 * Fetch a single saved analysis result by id.
 */
export async function getSavedResultById(id: string): Promise<SavedAnalysisResult | null> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/results/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  return handleResponse<SavedAnalysisResult>(res);
}

/**
 * Save an analysis result (create or update).
 */
export async function saveAnalysisResult(
  data: Omit<SavedAnalysisResult, "id" | "created_at" | "updated_at"> & { id?: string }
): Promise<SavedAnalysisResult> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/results`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(data),
  });
  return handleResponse<SavedAnalysisResult>(res);
}

/**
 * Delete a saved analysis result by id.
 */
export async function deleteSavedResult(id: string): Promise<void> {
  const res = await fetch(`${getBase()}/api/stack-analyzer/results/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  await handleResponse<{ success: boolean }>(res);
}
