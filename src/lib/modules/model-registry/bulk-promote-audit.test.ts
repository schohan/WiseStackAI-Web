import { describe, expect, it } from "vitest";
import {
  formatBulkPromoteAuditSummary,
  formatPromoteAuditSummary,
} from "./bulk-promote-audit";

describe("formatPromoteAuditSummary", () => {
  it("summarizes a create", () => {
    expect(
      formatPromoteAuditSummary({ mode: "create", inferenceId: "openai/gpt-4o" }),
    ).toBe("Created openai/gpt-4o");
  });

  it("includes changed fields for an update", () => {
    expect(
      formatPromoteAuditSummary({
        mode: "update",
        inferenceId: "openai/gpt-4o",
        changedFields: ["name", "pricing"],
      }),
    ).toBe("Updated openai/gpt-4o (name, pricing)");
  });
});

describe("formatBulkPromoteAuditSummary", () => {
  it("summarizes bulk promote counts", () => {
    expect(
      formatBulkPromoteAuditSummary({
        created: 12,
        updated: 3,
        unchanged: 5,
        skipped: 2,
        failed: 1,
      }),
    ).toBe("12 created, 3 updated, 5 unchanged, 2 skipped, 1 failed");
  });
});
