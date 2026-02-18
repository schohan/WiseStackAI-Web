/**
 * Mock evaluation: runs filter against a tiny in-memory catalog and returns ExplainableMatch[].
 * Uses MockResultBuilder (Req 3 explainability); replace with real backend when available.
 */

import type { AIStackFilter, ExplainableMatch } from "./stack-analyzer-types.js";
import { MockResultBuilder } from "./mock-result-builder.js";

/**
 * Run mock evaluation: build ExplainableMatch[] from filters using MockResultBuilder.
 * Same results are shown when the user clicks "Run Analysis" (via API or direct call).
 */
export function runMockEvaluation(filters: AIStackFilter): ExplainableMatch[] {
  return new MockResultBuilder(filters).build();
}
