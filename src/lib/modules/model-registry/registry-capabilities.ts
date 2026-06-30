/**
 * Canonical registry capability labels (cards + filters).
 * Support-flag labels come from inference `supports*` — see `capabilitiesFromInferenceDoc`.
 * Other labels come from OpenRouter modalities, model category, and catalog capabilities.
 */

/** Labels mapped from inference `supports*` booleans. */
export const REGISTRY_SUPPORT_FLAG_LABELS = [
  "Chat",
  "Text-to-image",
  "Image editing",
  "Text-to-speech",
  "Text-to-video",
  "Image-to-video",
] as const;

export type RegistrySupportFlagLabel = (typeof REGISTRY_SUPPORT_FLAG_LABELS)[number];

export interface RegistryCapabilityFilterTier {
  id: string;
  label: string;
  filters: readonly string[];
}

/** Use-case-oriented capability filter tiers shown in model pickers and registry browse. */
export const REGISTRY_CAPABILITY_FILTER_TIERS: readonly RegistryCapabilityFilterTier[] = [
  {
    id: "core-text",
    label: "Core text",
    filters: ["Chat", "Reasoning", "Code"],
  },
  {
    id: "rag-stack",
    label: "RAG stack",
    filters: ["Embedding", "Reranking"],
  },
  {
    id: "agents",
    label: "Agents",
    filters: ["Function calling / Tools"],
  },
  {
    id: "multimodal",
    label: "Multimodal",
    filters: ["Vision", "Speech-to-text", "Text-to-speech"],
  },
  {
    id: "generation",
    label: "Generation",
    filters: [
      "Text-to-image",
      "Image editing",
      "Text-to-video",
      "Image-to-video",
    ],
  },
] as const;

export const REGISTRY_CAPABILITY_FILTER_OPTIONS: readonly string[] =
  REGISTRY_CAPABILITY_FILTER_TIERS.flatMap((tier) => tier.filters);

export type RegistryCapabilityFilterLabel =
  (typeof REGISTRY_CAPABILITY_FILTER_OPTIONS)[number];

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
  rerank: "Reranking",
  reranking: "Reranking",
  stt: "Speech-to-text",
  asr: "Speech-to-text",
  transcription: "Speech-to-text",
};

/** Map an OpenRouter modality token to a use-case capability label. */
export function modalityToCapabilityLabel(
  modality: string,
  direction: "input" | "output",
): string | null {
  const low = modality.trim().toLowerCase();
  if (!low) return null;

  if (direction === "input") {
    if (low === "image") return "Vision";
    if (low === "audio") return "Speech-to-text";
  } else {
    if (low === "image") return "Text-to-image";
    if (low === "audio") return "Text-to-speech";
    if (low === "embed" || low === "embeddings") return "Embedding";
  }

  if (low === "text" || low === "file" || low === "video") return null;

  return MODALITY_LABELS[low] ?? null;
}

/** Parse `text+image->text+image` style OpenRouter modality strings. */
export function capabilitiesFromModalityString(modality: string): string[] {
  const arrow = modality.toLowerCase().indexOf("->");
  if (arrow < 0) return [];

  const caps: string[] = [];
  const inputPart = modality.slice(0, arrow);
  const outputPart = modality.slice(arrow + 2);

  for (const token of inputPart.split("+")) {
    const label = modalityToCapabilityLabel(token, "input");
    if (label && !caps.includes(label)) caps.push(label);
  }
  for (const token of outputPart.split("+")) {
    const label = modalityToCapabilityLabel(token, "output");
    if (label && !caps.includes(label)) caps.push(label);
  }

  return caps;
}

export function normalizeCapabilityLabel(label: string): string {
  return label.trim().toLowerCase();
}

function isChatCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "chat" ||
    c.includes("conversation") ||
    c === "text-generation" ||
    c === "text generation"
  );
}

function isReasoningCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "reasoning" ||
    c.includes("chain-of-thought") ||
    c.includes("chain of thought") ||
    c === "thinking"
  );
}

function isCodeCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "code" ||
    c.includes("code-generation") ||
    c.includes("code generation") ||
    c.includes("code-completion") ||
    c.includes("code completion")
  );
}

function isEmbeddingCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "embedding" ||
    c === "embed" ||
    c === "embeddings" ||
    c.includes("embed")
  );
}

function isRerankingCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "reranking" ||
    c === "rerank" ||
    c.includes("rerank") ||
    c.includes("cross-encoder") ||
    c.includes("cross encoder")
  );
}

function isToolsCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "tools" ||
    c === "tool" ||
    c.includes("function-calling") ||
    c.includes("function calling") ||
    c.includes("tool-use") ||
    c.includes("tool use")
  );
}

function isVisionCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  if (isTextToImageCapabilityLabel(label)) return false;
  if (isImageEditingCapabilityLabel(label)) return false;
  if (isTextToVideoCapabilityLabel(label) || isImageToVideoCapabilityLabel(label)) {
    return false;
  }
  return (
    c === "vision" ||
    c.includes("image-understanding") ||
    c.includes("image understanding") ||
    c.includes("visual qa") ||
    c.includes("visual-qa")
  );
}

function isSpeechToTextCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "speech-to-text" ||
    c.includes("speech to text") ||
    c === "transcription" ||
    c === "stt" ||
    c === "asr" ||
    c.includes("transcrib")
  );
}

function isTextToSpeechCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  if (isSpeechToTextCapabilityLabel(label)) return false;
  return (
    c === "text-to-speech" ||
    c.includes("text to speech") ||
    c === "tts" ||
    c.includes("text-to-speech")
  );
}

function isTextToImageCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "text-to-image" ||
    c.includes("text-to-image") ||
    c.includes("text to image") ||
    c === "image generation"
  );
}

function isImageEditingCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return (
    c === "image editing" ||
    c.includes("image-editing") ||
    c.includes("image editing") ||
    c.includes("inpaint")
  );
}

function isTextToVideoCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return c.includes("text-to-video") || c.includes("text to video");
}

function isImageToVideoCapabilityLabel(label: string): boolean {
  const c = normalizeCapabilityLabel(label);
  return c.includes("image-to-video") || c.includes("image to video");
}

/** True when a model capability satisfies a single filter label. */
export function capabilityMatchesFilterLabel(
  modelCapabilities: string[],
  filterLabel: string,
): boolean {
  const caps = modelCapabilities.map(normalizeCapabilityLabel).filter(Boolean);
  const f = normalizeCapabilityLabel(filterLabel);
  if (caps.includes(f)) return true;

  if (f === "chat") return caps.some(isChatCapabilityLabel);
  if (f === "reasoning") return caps.some(isReasoningCapabilityLabel);
  if (f === "code") return caps.some(isCodeCapabilityLabel);
  if (f === "embedding") return caps.some(isEmbeddingCapabilityLabel);
  if (f === "reranking") return caps.some(isRerankingCapabilityLabel);
  if (f === "function calling / tools") return caps.some(isToolsCapabilityLabel);
  if (f === "vision") return caps.some(isVisionCapabilityLabel);
  if (f === "speech-to-text") return caps.some(isSpeechToTextCapabilityLabel);
  if (f === "text-to-speech") return caps.some(isTextToSpeechCapabilityLabel);
  if (f === "text-to-image") return caps.some(isTextToImageCapabilityLabel);
  if (f === "image editing") return caps.some(isImageEditingCapabilityLabel);
  if (f === "text-to-video") return caps.some(isTextToVideoCapabilityLabel);
  if (f === "image-to-video") return caps.some(isImageToVideoCapabilityLabel);

  return caps.some((c) => c === f || c.includes(f) || f.includes(c));
}

/** True when every selected filter label is present on the model (AND). */
export function registryCapabilityMatchesFilter(
  modelCapabilities: string[],
  filterLabels: string[],
): boolean {
  if (!filterLabels.length) return true;
  return filterLabels.every((f) =>
    capabilityMatchesFilterLabel(modelCapabilities, f),
  );
}

/** Count models matching each canonical filter label (faceted browse). */
export function computeRegistryCapabilityCounts(
  rows: ReadonlyArray<{ capabilities: string[] }>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const label of REGISTRY_CAPABILITY_FILTER_OPTIONS) {
    counts[label] = rows.filter((row) =>
      capabilityMatchesFilterLabel(row.capabilities, label),
    ).length;
  }
  return counts;
}
