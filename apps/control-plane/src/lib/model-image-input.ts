/**
 * Whether a model accepts images as input. Ingested models carry OpenRouter input modalities;
 * the derived capability label "Vision" says the same for models listed without them.
 * Shared by the run check (server) and the model pickers (browser), so it imports nothing.
 */
export interface ImageInputFacts {
  readsImages?: boolean;
  capabilities?: readonly string[] | null;
  inputModalities?: readonly string[] | null;
  artificialAnalysis?: { inputModalities?: readonly string[] | null } | null;
}

export function modelReadsImages(model: ImageInputFacts): boolean {
  if (model.readsImages !== undefined) return model.readsImages;
  const modalities = [...(model.inputModalities ?? []), ...(model.artificialAnalysis?.inputModalities ?? [])];
  if (modalities.some((modality) => modality.trim().toLowerCase() === "image")) return true;
  return (model.capabilities ?? []).some((capability) => {
    const label = capability.trim().toLowerCase();
    return label === "vision" || label === "image-to-text";
  });
}
