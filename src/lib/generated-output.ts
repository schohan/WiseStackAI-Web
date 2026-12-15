export const GENERATED_OUTPUT_KINDS = ["text", "image", "audio", "video"] as const;
export type GeneratedOutputKind = (typeof GENERATED_OUTPUT_KINDS)[number];

export const GENERATED_MEDIA_KINDS = ["image", "audio", "video"] as const;
export type GeneratedMediaKind = (typeof GENERATED_MEDIA_KINDS)[number];

export interface GeneratedAsset {
  kind: GeneratedMediaKind;
  url: string;
  mimeType?: string;
  alt?: string;
  posterUrl?: string;
}

const KIND_BY_CAPABILITY: Record<string, GeneratedOutputKind> = {
  "text-to-text": "text",
  chat: "text",
  reasoning: "text",
  code: "text",
  "structured outputs": "text",
  "speech-to-text": "text",
  "function calling / tools": "text",
  embedding: "text",
  reranking: "text",
  "text-to-image": "image",
  "image editing": "image",
  "text-to-speech": "audio",
  "audio-to-audio": "audio",
  "text-to-video": "video",
  "image-to-video": "video",
};

const KIND_ORDER: GeneratedOutputKind[] = ["text", "image", "audio", "video"];

/** Output kinds a registry model can return, derived from its capability labels. */
export function promptOutputKinds(capabilities: readonly string[]): GeneratedOutputKind[] {
  const found = new Set<GeneratedOutputKind>();
  for (const raw of capabilities) {
    const kind = KIND_BY_CAPABILITY[raw.trim().toLowerCase()];
    if (kind) found.add(kind);
  }
  if (found.size === 0) found.add("text");
  return KIND_ORDER.filter((kind) => found.has(kind));
}

const MODALITY_TO_KIND: Record<string, GeneratedOutputKind> = {
  text: "text",
  image: "image",
  audio: "audio",
  speech: "audio",
  video: "video",
};

/**
 * Prefer the model's real output modalities. Capability chips include inputs
 * such as Vision, so they are only used when no output modality list exists.
 */
export function promptOutputKindsFromModel(input: {
  capabilities?: readonly string[];
  outputModalities?: readonly string[];
}): GeneratedOutputKind[] {
  const fromModalities = new Set<GeneratedOutputKind>();
  for (const raw of input.outputModalities ?? []) {
    const kind = MODALITY_TO_KIND[raw.trim().toLowerCase()];
    if (kind) fromModalities.add(kind);
  }
  if (fromModalities.size > 0) {
    return KIND_ORDER.filter((kind) => fromModalities.has(kind));
  }
  return promptOutputKinds(input.capabilities ?? []);
}

export function promptHasMedia(kinds: readonly GeneratedOutputKind[]): boolean {
  return kinds.some((kind) => kind !== "text");
}

export function promptPlaceholder(capabilities: readonly string[]): string {
  const media = promptOutputKinds(capabilities).filter((kind) => kind !== "text");
  if (media.length === 1 && media[0] === "image") {
    return "Describe the image you want this model to generate.";
  }
  if (media.length === 1 && media[0] === "audio") {
    return "Describe the audio you want this model to generate.";
  }
  if (media.length === 1 && media[0] === "video") {
    return "Describe the video you want this model to generate.";
  }
  if (media.length > 1) return "Describe what you want this model to generate.";
  return "Ask this model something short and representative.";
}

export function promptWaitingLabel(capabilities: readonly string[]): string {
  const media = promptOutputKinds(capabilities).filter((kind) => kind !== "text");
  if (media.length === 1) return `Waiting for ${media[0]}…`;
  if (media.length > 1) return "Waiting for generated media…";
  return "Waiting for the model…";
}

/** Allow only http(s) URLs and data URLs whose type matches the asset. */
export function safeMediaSrc(url: string, kind: GeneratedMediaKind): string | null {
  const value = url.trim();
  if (/^https?:\/\//i.test(value)) return value;
  const prefix = kind === "image" ? "data:image/" : kind === "audio" ? "data:audio/" : "data:video/";
  if (value.toLowerCase().startsWith(prefix)) return value;
  return null;
}
