import { InsufficientCreditsError } from "../billing/workflows/accounts/billing.schema";
import { DatasetLimitError } from "../golden-datasets/workflows/datasets/golden-dataset.schema";
import { QuickCompareFeatureDisabledError } from "../quick-compare/workflows/quick-compare/quick-compare.schema";
import {
  ExampleInFlightError,
  ExampleMockModeError,
  ExampleModelMissingError,
  ExampleNotReadyError,
} from "./example-showcase.schema";

export function exampleJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function exampleErrorResponse(err: unknown): Response {
  if (err instanceof ExampleMockModeError) {
    return exampleJson({ error: err.message, code: "MOCK_MODE" }, 409);
  }
  if (err instanceof ExampleInFlightError) {
    return exampleJson({ error: err.message, code: "IN_FLIGHT" }, 409);
  }
  if (err instanceof ExampleNotReadyError) {
    return exampleJson({ error: err.message, code: "EXAMPLE_NOT_READY" }, 409);
  }
  if (err instanceof ExampleModelMissingError) {
    return exampleJson({ error: err.message, code: "MODEL_MISSING" }, 409);
  }
  if (err instanceof InsufficientCreditsError) {
    return exampleJson({ error: err.message, code: "INSUFFICIENT_CREDITS" }, 402);
  }
  if (err instanceof DatasetLimitError) {
    return exampleJson({ error: err.message, code: "DATASET_LIMIT" }, 409);
  }
  if (err instanceof QuickCompareFeatureDisabledError) {
    return exampleJson({ error: err.message, code: "FEATURE_DISABLED" }, 403);
  }
  const message = err instanceof Error ? err.message : "Example request failed";
  return exampleJson({ error: message, code: "EXAMPLE_FAILED" }, 400);
}
