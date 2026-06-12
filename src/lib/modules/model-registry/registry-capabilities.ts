/**
 * Canonical registry capability labels (cards + filters).
 * Derived from inference `supports*` flags — see `capabilitiesFromInferenceDoc`.
 */
export const REGISTRY_SUPPORT_FLAG_LABELS = [
  "Chat",
  "Text-to-image",
  "Image editing",
  "Text-to-speech",
  "Text-to-video",
  "Image-to-video",
] as const;

export type RegistrySupportFlagLabel = (typeof REGISTRY_SUPPORT_FLAG_LABELS)[number];

/** Filter sidebar options — matches labels shown on model cards. */
export const REGISTRY_CAPABILITY_FILTER_OPTIONS: readonly RegistrySupportFlagLabel[] =
  REGISTRY_SUPPORT_FLAG_LABELS;

export const INFERENCE_SUPPORT_FLAGS: ReadonlyArray<readonly [string, string]> = [
  ["supportsLlmText", "Chat"],
  ["supports_llm_text", "Chat"],
  ["supportsTextToImage", "Text-to-image"],
  ["supports_text_to_image", "Text-to-image"],
  ["supportsImageEditing", "Image editing"],
  ["supports_image_editing", "Image editing"],
  ["supportsTextToSpeech", "Text-to-speech"],
  ["supports_text_to_speech", "Text-to-speech"],
  ["supportsTextToVideo", "Text-to-video"],
  ["supports_text_to_video", "Text-to-video"],
  ["supportsImageToVideo", "Image-to-video"],
  ["supports_image_to_video", "Image-to-video"],
];

/** Legacy `stagedModels` supports* fields → `capabilities[]` slugs. */
export const STAGED_SUPPORT_FLAG_CAPABILITIES: ReadonlyArray<readonly [string, string]> = [
  ["supportsLlmText", "chat"],
  ["supportsTextToImage", "text-to-image"],
  ["supportsImageEditing", "image-editing"],
  ["supportsTextToSpeech", "text-to-speech"],
  ["supportsTextToVideo", "text-to-video"],
  ["supportsImageToVideo", "image-to-video"],
];

export const STAGED_SUPPORT_FLAG_FIELDS = STAGED_SUPPORT_FLAG_CAPABILITIES.map(
  ([field]) => field,
);

/** Merge legacy supports* booleans into a capabilities array (case-insensitive dedupe). */
export function mergeSupportFlagsIntoCapabilities(
  capabilities: string[],
  doc: Record<string, unknown>,
): string[] {
  const merged = [...capabilities];
  const seen = new Set(merged.map(normalizeCapabilityLabel));

  for (const [field, capability] of STAGED_SUPPORT_FLAG_CAPABILITIES) {
    if (doc[field] !== true) continue;
    const key = normalizeCapabilityLabel(capability);
    if (seen.has(key)) continue;
    merged.push(capability);
    seen.add(key);
  }

  return merged;
}

export const MODALITY_LABELS: Record<string, string> = {
  text: "Text",
  image: "Image",
  audio: "Audio",
  video: "Video",
  embed: "Embedding",
  embeddings: "Embedding",
  tool: "Tools",
  tools: "Tools",
  json: "JSON",
  code: "Code",
};

export function normalizeCapabilityLabel(label: string): string {
  return label.trim().toLowerCase();
}

/** True when every selected filter label is present on the model (AND). */
export function registryCapabilityMatchesFilter(
  modelCapabilities: string[],
  filterLabels: string[],
): boolean {
  if (!filterLabels.length) return true;
  const row = new Set(modelCapabilities.map(normalizeCapabilityLabel));
  return filterLabels.every((f) => row.has(normalizeCapabilityLabel(f)));
}
