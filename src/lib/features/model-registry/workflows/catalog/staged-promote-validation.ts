import type { ModelDocument, ProviderDocument } from "./model-registry.schema";
import { resolveStagedModelCapabilities } from "./inference-registry.service";
import { modelRequiresContextWindow } from "./registry-capabilities";
import {
  buildInferencePayloadFromStaged,
  resolveInferenceId,
} from "./staged-to-inference";

export type StagedPromoteValidationResult =
  | { ok: true; inferenceId: string }
  | { ok: false; code: string; message: string };

export function validateStagedForPromotion(
  staged: ModelDocument,
  provider: ProviderDocument | null,
): StagedPromoteValidationResult {
  if (!provider) {
    return { ok: false, code: "MISSING_PROVIDER", message: "Provider not found" };
  }

  if (!staged.displayName?.trim()) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELDS",
      message: "Display name is required",
    };
  }

  if (!staged.identifier?.trim()) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELDS",
      message: "Identifier is required",
    };
  }

  const contextWindow = staged.contextWindow;
  const requiresContextWindow = modelRequiresContextWindow(
    resolveStagedModelCapabilities(staged),
    staged.artificialAnalysis?.outputModalities,
  );
  if (
    !Number.isFinite(contextWindow) ||
    contextWindow < 0 ||
    (contextWindow === 0 && requiresContextWindow)
  ) {
    return {
      ok: false,
      code: "INVALID_CONTEXT_WINDOW",
      message: requiresContextWindow
        ? "Context window must be a positive number"
        : "Context window must be zero or a positive number",
    };
  }

  const pricing = staged.pricing;
  if (
    !pricing ||
    !Number.isFinite(pricing.input1kTokens) ||
    !Number.isFinite(pricing.output1kTokens)
  ) {
    return {
      ok: false,
      code: "INVALID_PRICING",
      message: "Pricing must include valid input and output rates",
    };
  }

  let inferenceId: string;
  try {
    inferenceId = resolveInferenceId(staged, provider);
  } catch {
    return {
      ok: false,
      code: "INVALID_INFERENCE_ID",
      message: "Could not resolve inference ID",
    };
  }

  if (!inferenceId.trim() || !inferenceId.includes("/")) {
    return {
      ok: false,
      code: "INVALID_INFERENCE_ID",
      message: "Inference ID must include a provider prefix",
    };
  }

  try {
    buildInferencePayloadFromStaged(staged, provider, inferenceId);
  } catch (err) {
    return {
      ok: false,
      code: "PAYLOAD_BUILD_FAILED",
      message:
        err instanceof Error ? err.message : "Failed to build inference payload",
    };
  }

  return { ok: true, inferenceId };
}
