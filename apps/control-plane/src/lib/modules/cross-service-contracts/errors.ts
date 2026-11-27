import type { ZodError } from "zod";

/**
 * Thrown when a payload fails validation against one of the canonical contract
 * schemas in `contracts/`. Carries the offending payload (truncated for logs)
 * and the underlying zod error for debugging.
 *
 * Routes that catch this should respond 400 with a stable error code; never
 * leak the full payload back to the client.
 */
export class ContractValidationError extends Error {
  public readonly contract: string;
  public readonly issues: ZodError["issues"];
  public readonly payload: unknown;

  constructor(contract: string, zodError: ZodError, payload: unknown) {
    const summary = zodError.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
      .join("; ");
    super(`[${contract}] ${summary}${zodError.issues.length > 3 ? " (...)" : ""}`);
    this.name = "ContractValidationError";
    this.contract = contract;
    this.issues = zodError.issues;
    this.payload = payload;
  }
}
