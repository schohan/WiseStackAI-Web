import { modelRefusal } from "../model-access/model-refusal";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { InsufficientCreditsError } from "../../features/billing/workflows/accounts/billing.schema";
import { QuickCompareBackendError } from "../quick-compare-backend-client";
import { PromptNotFoundError } from "../prompts/prompt.schema";
import {
  jsonResponse,
  parseObjectId,
  withQuickCompareAuth,
} from "../../features/quick-compare/workflows/quick-compare/quick-compare-http";
import {
  QuickPromptInvalidStateError,
  QuickPromptNotFoundError,
} from "./quick-prompt.schema";
import { QuickPromptService } from "./quick-prompt.service";

export { jsonResponse, parseObjectId, withQuickCompareAuth };

export function quickPromptErrorResponse(err: unknown): Response {
  const refusal = modelRefusal(err);
  if (refusal) return jsonResponse(refusal, 400);
  if (err instanceof QuickPromptNotFoundError || err instanceof PromptNotFoundError) {
    return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
  }
  if (err instanceof QuickPromptInvalidStateError) {
    return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  }
  if (err instanceof InsufficientCreditsError) {
    return jsonResponse(
      {
        error: err.message,
        code: "INSUFFICIENT_CREDITS",
        balance: err.balance,
        required: err.required,
      },
      402,
    );
  }
  if (err instanceof QuickCompareBackendError) {
    return jsonResponse(
      { error: err.message, code: err.code ?? "PROMPT_BACKEND_ERROR" },
      err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 503,
    );
  }
  console.error("[quick-prompt]", err);
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

export function quickPromptService(
  db: ConstructorParameters<typeof QuickPromptService>[0],
  orgId: ObjectId,
): QuickPromptService {
  return new QuickPromptService(db, orgId);
}

export async function readJsonBody(context: APIContext): Promise<Record<string, unknown> | Response> {
  try {
    return (await context.request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
}
