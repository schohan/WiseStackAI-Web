/**
 * Canonical registry capability labels (cards + filters).
 * Support-flag labels come from inference `supports*` — see `capabilitiesFromInferenceDoc`.
 * Other labels come from OpenRouter modalities, Hugging Face pipeline tags, and catalog capabilities.
 *
 * Text-to-text = text-in → text-out generation (HF `text-generation` / `text2text-generation`,
 * OpenRouter `text->text`). Chat = conversational / chat-tuned. Chat-tuned LLMs typically have both.
 */

/** Labels mapped from inference `supports*` booleans. */
export const REGISTRY_SUPPORT_FLAG_LABELS = [
  "Text-to-text",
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
    filters: ["Text-to-text", "Chat", "Reasoning", "Code", "Structured outputs"],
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
    filters: [
      "Vision",
      "Speech-to-text",
      "Text-to-speech",
      "Video understanding",
      "Document",
      "Any-to-any",
    ],
  },
  {
    id: "generation",
    label: "Generation",
    filters: [
      "Text-to-image",
      "Image editing",
      "Text-to-video",
      "Image-to-video",
      "Audio-to-audio",
      "Text-to-3D",
      "Image-to-3D",
    ],
  },
] as const;

export const REGISTRY_CAPABILITY_FILTER_OPTIONS: readonly string[] =
  REGISTRY_CAPABILITY_FILTER_TIERS.flatMap((tier) => tier.filters);

export type RegistryCapabilityFilterLabel =
  (typeof REGISTRY_CAPABILITY_FILTER_OPTIONS)[number];

/**
 * Hugging Face pipeline tags + OpenRouter tokens → canonical eval chips.
 * Keys are `normalizeCapabilityLabel` values (lowercase, trimmed).
 */
export const CANONICAL_CAPABILITY_SYNONYMS: Record<string, string> = {
  "grounded-qa": "Grounded Q&A",
  "grounded-q&a": "Grounded Q&A",
  "grounded qa": "Grounded Q&A",
  "grounded question answering": "Grounded Q&A",
  "grounded-question-answering": "Grounded Q&A",
  "grounded q&a": "Grounded Q&A",
  "text-to-text": "Text-to-text",
  "text-generation": "Text-to-text",
  "text generation": "Text-to-text",
  "text2text-generation": "Text-to-text",
  "text2text generation": "Text-to-text",
  text2text: "Text-to-text",
  llm_text: "Text-to-text",
  "llm-text": "Text-to-text",
  "llm text": "Text-to-text",
  completion: "Text-to-text",

  chat: "Chat",
  conversational: "Chat",
  conversation: "Chat",
  "conversational-ai": "Chat",
  "dialogue-modeling": "Chat",
  "dialogue-generation": "Chat",
  "dialogue modeling": "Chat",
  "dialogue generation": "Chat",

  reasoning: "Reasoning",
  thinking: "Reasoning",
  "chain-of-thought": "Reasoning",
  "chain of thought": "Reasoning",

  code: "Code",
  "code-generation": "Code",
  "code generation": "Code",
  "code-completion": "Code",
  "code completion": "Code",

  "structured outputs": "Structured outputs",
  "structured-outputs": "Structured outputs",
  structured_outputs: "Structured outputs",
  "json-mode": "Structured outputs",
  "json mode": "Structured outputs",
  json: "Structured outputs",
  response_format: "Structured outputs",
  "response format": "Structured outputs",
  decisions: "Structured outputs",
  decision: "Structured outputs",

  embed: "Embedding",
  embedding: "Embedding",
  embeddings: "Embedding",
  "feature-extraction": "Embedding",
  "feature extraction": "Embedding",
  "sentence-similarity": "Embedding",
  "sentence similarity": "Embedding",

  rerank: "Reranking",
  reranking: "Reranking",
  "text-ranking": "Reranking",
  "text ranking": "Reranking",
  "cross-encoder": "Reranking",
  "cross encoder": "Reranking",

  tools: "Function calling / Tools",
  tool: "Function calling / Tools",
  "function-calling": "Function calling / Tools",
  "function calling": "Function calling / Tools",
  "function calling / tools": "Function calling / Tools",
  "tool-use": "Function calling / Tools",
  "tool use": "Function calling / Tools",
  tool_choice: "Function calling / Tools",

  vision: "Vision",
  "image-understanding": "Vision",
  "image understanding": "Vision",
  "image-text-to-text": "Vision",
  "image text to text": "Vision",
  "image-to-text": "Vision",
  "image to text": "Vision",
  "image-captioning": "Vision",
  "image captioning": "Vision",
  "visual-question-answering": "Vision",
  "visual question answering": "Vision",
  "visual qa": "Vision",
  "visual-qa": "Vision",

  "speech-to-text": "Speech-to-text",
  "speech to text": "Speech-to-text",
  transcription: "Speech-to-text",
  stt: "Speech-to-text",
  asr: "Speech-to-text",
  "automatic-speech-recognition": "Speech-to-text",
  "automatic speech recognition": "Speech-to-text",
  "audio-text-to-text": "Speech-to-text",
  "audio text to text": "Speech-to-text",

  "text-to-speech": "Text-to-speech",
  "text to speech": "Text-to-speech",
  tts: "Text-to-speech",
  "text-to-audio": "Text-to-speech",
  "text to audio": "Text-to-speech",
  speech: "Text-to-speech",

  "text-to-image": "Text-to-image",
  "text to image": "Text-to-image",
  "image generation": "Text-to-image",

  "image editing": "Image editing",
  "image-editing": "Image editing",
  "image-to-image": "Image editing",
  "image to image": "Image editing",
  "image-text-to-image": "Image editing",
  "image text to image": "Image editing",
  inpaint: "Image editing",
  inpainting: "Image editing",
  "image-inpainting": "Image editing",

  "text-to-video": "Text-to-video",
  "text to video": "Text-to-video",

  "image-to-video": "Image-to-video",
  "image to video": "Image-to-video",
  "image-text-to-video": "Image-to-video",

  "video understanding": "Video understanding",
  "video-understanding": "Video understanding",
  "video-text-to-text": "Video understanding",
  "video text to text": "Video understanding",
  "video-classification": "Video understanding",
  "video classification": "Video understanding",

  document: "Document",
  file: "Document",
  "document-question-answering": "Document",
  "document question answering": "Document",
  "visual-document-retrieval": "Document",
  "visual document retrieval": "Document",

  "any-to-any": "Any-to-any",
  "any to any": "Any-to-any",

  "audio-to-audio": "Audio-to-audio",
  "audio to audio": "Audio-to-audio",

  "text-to-3d": "Text-to-3D",
  "text to 3d": "Text-to-3D",
  "text-to-3D": "Text-to-3D",

  "image-to-3d": "Image-to-3D",
  "image to 3d": "Image-to-3D",
  "image-to-3D": "Image-to-3D",
};

export const INFERENCE_SUPPORT_FLAGS: ReadonlyArray<readonly [string, string]> = [
  ["supportsLlmText", "Text-to-text"],
  ["supportsLlmText", "Chat"],
  ["supports_llm_text", "Text-to-text"],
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
  ["supportsLlmText", "text-to-text"],
  ["supportsLlmText", "chat"],
  ["supportsTextToImage", "text-to-image"],
  ["supportsImageEditing", "image-editing"],
  ["supportsTextToSpeech", "text-to-speech"],
  ["supportsTextToVideo", "text-to-video"],
  ["supportsImageToVideo", "image-to-video"],
];

export const STAGED_SUPPORT_FLAG_FIELDS = [
  ...new Set(STAGED_SUPPORT_FLAG_CAPABILITIES.map(([field]) => field)),
];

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
  text: "Text-to-text",
  image: "Image",
  audio: "Audio",
  video: "Video",
  embed: "Embedding",
  embeddings: "Embedding",
  tool: "Function calling / Tools",
  tools: "Function calling / Tools",
  json: "Structured outputs",
  code: "Code",
  rerank: "Reranking",
  reranking: "Reranking",
  stt: "Speech-to-text",
  asr: "Speech-to-text",
  transcription: "Speech-to-text",
  speech: "Text-to-speech",
  file: "Document",
  decisions: "Structured outputs",
};

function pushUniqueCapability(caps: string[], label: string | null | undefined): void {
  if (!label || caps.includes(label)) return;
  caps.push(label);
}

function modalityTokens(values: readonly string[]): string[] {
  return values.map((value) => value.trim().toLowerCase()).filter(Boolean);
}

/**
 * Pair input and output modalities.
 * Video output with a text prompt is Text-to-video. Video output with an image
 * prompt is Image-to-video. Image, audio, and video inputs count as understanding
 * only when the model also emits text; otherwise they are generator inputs.
 * A video output with no known inputs stays Text-to-video.
 */
export function capabilitiesFromInputOutputModalities(
  inputs: readonly string[],
  outputs: readonly string[],
): string[] {
  const inTokens = modalityTokens(inputs);
  const outTokens = modalityTokens(outputs);
  const textOut = outTokens.includes("text");
  const caps: string[] = [];

  for (const token of outTokens) {
    if (token === "video") continue;
    pushUniqueCapability(caps, modalityToCapabilityLabel(token, "output"));
  }

  for (const token of inTokens) {
    if (!textOut && (token === "image" || token === "audio" || token === "video")) continue;
    pushUniqueCapability(caps, modalityToCapabilityLabel(token, "input"));
  }

  if (outTokens.includes("video")) {
    if (inTokens.length === 0 || inTokens.includes("text")) {
      pushUniqueCapability(caps, "Text-to-video");
    }
    if (inTokens.includes("image")) {
      pushUniqueCapability(caps, "Image-to-video");
    }
  }

  return caps;
}

/** Text models need a token window. Video, image, speech, and embedding models often report none. */
const CONTEXT_WINDOW_OPTIONAL_LABELS = new Set<string>([
  "Text-to-image",
  "Image editing",
  "Speech-to-text",
  "Text-to-speech",
  "Text-to-video",
  "Image-to-video",
  "Audio-to-audio",
  "Text-to-3D",
  "Image-to-3D",
  "Embedding",
  "Reranking",
]);

export function modelRequiresContextWindow(
  capabilities: readonly string[],
  outputModalities: readonly string[] = [],
): boolean {
  const labels = capabilities.map((cap) => canonicalizeCapabilityLabel(cap));
  if (labels.some((label) => label === "Text-to-text" || label === "Chat")) return true;
  // The Structured outputs label also covers text and JSON generation.
  if (modalityTokens(outputModalities).some((modality) => modality === "decisions" || modality === "decision")) {
    return false;
  }
  if (labels.some((label) => CONTEXT_WINDOW_OPTIONAL_LABELS.has(label))) return false;
  return true;
}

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
    if (low === "video") return "Video understanding";
    if (low === "file") return "Document";
    if (low === "text") return null;
  } else {
    if (low === "text") return "Text-to-text";
    if (low === "image") return "Text-to-image";
    if (low === "audio" || low === "speech") return "Text-to-speech";
    if (low === "video") return "Text-to-video";
    if (low === "embed" || low === "embeddings") return "Embedding";
    if (low === "rerank" || low === "reranking") return "Reranking";
    if (low === "transcription") return "Speech-to-text";
    if (low === "decisions" || low === "decision") return "Structured outputs";
    if (low === "file") return "Document";
  }

  return CANONICAL_CAPABILITY_SYNONYMS[low] ?? MODALITY_LABELS[low] ?? null;
}

/** Parse `text+image->text+image` style OpenRouter modality strings. */
export function capabilitiesFromModalityString(modality: string): string[] {
  const arrow = modality.toLowerCase().indexOf("->");
  if (arrow < 0) return [];

  return capabilitiesFromInputOutputModalities(
    modality.slice(0, arrow).split("+"),
    modality.slice(arrow + 2).split("+"),
  );
}

export function normalizeCapabilityLabel(label: string): string {
  return label.trim().toLowerCase();
}

/** Map a stored slug, HF pipeline tag, or OpenRouter token onto a canonical chip label. */
export function canonicalizeCapabilityLabel(raw: string): string {
  const c = normalizeCapabilityLabel(raw);
  if (!c) return "";

  const exact = CANONICAL_CAPABILITY_SYNONYMS[c];
  if (exact) return exact;

  if (c.startsWith("dialogue") || c.includes("conversation")) return "Chat";
  if (c.includes("chain-of-thought") || c.includes("chain of thought")) return "Reasoning";
  if (c.includes("code-generation") || c.includes("code generation")) return "Code";
  if (c.includes("code-completion") || c.includes("code completion")) return "Code";
  if (c.includes("function-calling") || c.includes("function calling")) {
    return "Function calling / Tools";
  }
  if (c.includes("tool-use") || c.includes("tool use")) return "Function calling / Tools";
  if (c.includes("cross-encoder") || c.includes("cross encoder")) return "Reranking";
  if (c.includes("transcrib")) return "Speech-to-text";
  if (c.includes("inpaint")) return "Image editing";
  if (c.includes("text-to-video") || c.includes("text to video")) return "Text-to-video";
  if (c.includes("image-to-video") || c.includes("image to video")) return "Image-to-video";
  if (c.includes("text-to-image") || c.includes("text to image")) return "Text-to-image";
  if (c.includes("text-to-speech") || c.includes("text to speech")) return "Text-to-speech";
  if (c.includes("text-to-3d") || c.includes("text to 3d")) return "Text-to-3D";
  if (c.includes("image-to-3d") || c.includes("image to 3d")) return "Image-to-3D";
  if (c.includes("embed")) return "Embedding";
  if (c.includes("rerank")) return "Reranking";

  return raw.trim().replace(/[-_]/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function isChatCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Chat";
}

function isTextToTextCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Text-to-text";
}

function isReasoningCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Reasoning";
}

function isCodeCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Code";
}

function isStructuredOutputsCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Structured outputs";
}

function isEmbeddingCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Embedding";
}

function isRerankingCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Reranking";
}

function isToolsCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Function calling / Tools";
}

function isTextToImageCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Text-to-image";
}

function isImageEditingCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Image editing";
}

function isTextToVideoCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Text-to-video";
}

function isImageToVideoCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Image-to-video";
}

function isVisionCapabilityLabel(label: string): boolean {
  if (isTextToImageCapabilityLabel(label)) return false;
  if (isImageEditingCapabilityLabel(label)) return false;
  if (isTextToVideoCapabilityLabel(label) || isImageToVideoCapabilityLabel(label)) {
    return false;
  }
  if (canonicalizeCapabilityLabel(label) === "Image-to-3D") return false;
  return canonicalizeCapabilityLabel(label) === "Vision";
}

function isSpeechToTextCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Speech-to-text";
}

function isTextToSpeechCapabilityLabel(label: string): boolean {
  if (isSpeechToTextCapabilityLabel(label)) return false;
  return canonicalizeCapabilityLabel(label) === "Text-to-speech";
}

function isVideoUnderstandingCapabilityLabel(label: string): boolean {
  if (isTextToVideoCapabilityLabel(label) || isImageToVideoCapabilityLabel(label)) {
    return false;
  }
  return canonicalizeCapabilityLabel(label) === "Video understanding";
}

function isDocumentCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Document";
}

function isAnyToAnyCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Any-to-any";
}

function isAudioToAudioCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Audio-to-audio";
}

function isTextTo3dCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Text-to-3D";
}

function isImageTo3dCapabilityLabel(label: string): boolean {
  return canonicalizeCapabilityLabel(label) === "Image-to-3D";
}

const FILTER_MATCHERS: Record<string, (label: string) => boolean> = {
  "text-to-text": isTextToTextCapabilityLabel,
  chat: isChatCapabilityLabel,
  reasoning: isReasoningCapabilityLabel,
  code: isCodeCapabilityLabel,
  "structured outputs": isStructuredOutputsCapabilityLabel,
  embedding: isEmbeddingCapabilityLabel,
  reranking: isRerankingCapabilityLabel,
  "function calling / tools": isToolsCapabilityLabel,
  vision: isVisionCapabilityLabel,
  "speech-to-text": isSpeechToTextCapabilityLabel,
  "text-to-speech": isTextToSpeechCapabilityLabel,
  "text-to-image": isTextToImageCapabilityLabel,
  "image editing": isImageEditingCapabilityLabel,
  "text-to-video": isTextToVideoCapabilityLabel,
  "image-to-video": isImageToVideoCapabilityLabel,
  "video understanding": isVideoUnderstandingCapabilityLabel,
  document: isDocumentCapabilityLabel,
  "any-to-any": isAnyToAnyCapabilityLabel,
  "audio-to-audio": isAudioToAudioCapabilityLabel,
  "text-to-3d": isTextTo3dCapabilityLabel,
  "image-to-3d": isImageTo3dCapabilityLabel,
};

/** True when a model capability satisfies a single filter label. */
export function capabilityMatchesFilterLabel(
  modelCapabilities: string[],
  filterLabel: string,
): boolean {
  const caps = modelCapabilities.map(normalizeCapabilityLabel).filter(Boolean);
  const f = normalizeCapabilityLabel(filterLabel);
  if (caps.includes(f)) return true;

  const canonicalFilter = normalizeCapabilityLabel(canonicalizeCapabilityLabel(filterLabel));
  if (
    modelCapabilities.some(
      (cap) => normalizeCapabilityLabel(canonicalizeCapabilityLabel(cap)) === canonicalFilter,
    )
  ) {
    return true;
  }

  const matcher = FILTER_MATCHERS[f] ?? FILTER_MATCHERS[canonicalFilter];
  if (matcher) return modelCapabilities.some(matcher);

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
