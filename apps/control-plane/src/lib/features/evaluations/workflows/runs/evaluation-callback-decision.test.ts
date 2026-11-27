import { describe, expect, it } from "vitest";
import { statusCallbackDecision } from "./evaluation-callback-decision";

describe("statusCallbackDecision", () => {
  it("applies queued and running updates", () => {
    expect(statusCallbackDecision("queued", "running")).toBe("apply");
    expect(statusCallbackDecision("running", "failed")).toBe("apply");
    expect(statusCallbackDecision("running", "cancelled")).toBe("apply");
  });

  it("defers completed until the result callback writes rows", () => {
    expect(statusCallbackDecision("running", "completed")).toBe("defer_completed");
  });

  it("treats a repeated terminal status as idempotent", () => {
    expect(statusCallbackDecision("completed", "completed")).toBe("idempotent");
    expect(statusCallbackDecision("failed", "failed")).toBe("idempotent");
  });

  it("rejects a regression or a callback for a definition", () => {
    expect(statusCallbackDecision("completed", "running")).toBe("conflict");
    expect(statusCallbackDecision("running", "queued")).toBe("conflict");
    expect(statusCallbackDecision("draft", "running")).toBe("conflict");
  });
});
