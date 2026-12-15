import { describe, expect, it } from "vitest";
import { maskSample, maskText, scanSamples, scanTexts, piiScanIsSettled, describePiiTotals } from "./pii-scan";
import type { GoldenDatasetSample } from "./golden-dataset.schema";

const sample = (id: string, input: unknown, extra: Partial<GoldenDatasetSample> = {}): GoldenDatasetSample => ({
  id,
  kind: "text_generation",
  input: input as never,
  expected: { type: "contains", value: "ok" },
  environment: {},
  metadata: {},
  tags: [],
  ...extra,
});

describe("PII detectors", () => {
  it.each([
    ["Write to jane.doe@example.co.uk today", "Write to [EMAIL] today", "email"],
    ["Card 4111 1111 1111 1111 expired", "Card [CARD] expired", "card"],
    ["SSN 123-45-6789 on file", "SSN [SSN] on file", "ssn"],
    ["Pay GB82 WEST 1234 5698 7654 32 now", "Pay [IBAN] now", "iban"],
    ["Call +1 415-555-0132 or (020) 7946 0958", "Call [PHONE] or [PHONE]", "phone"],
    ["Request from 203.0.113.42 failed", "Request from [IP] failed", "ip"],
    ["key sk-live_abcdefghijklmnop1234 leaked", "key [SECRET] leaked", "secret"],
    ["Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig", "Authorization: [SECRET]", "secret"],
    ["Patient: Maria Lopez, age 54", "Patient: [NAME], age 54", "name"],
  ])("masks %s", (text, masked, type) => {
    const result = maskText(text);
    expect(result.text).toBe(masked);
    expect(Object.keys(result.counts)).toContain(type);
  });

  it("leaves look-alikes alone", () => {
    for (const text of [
      "Order 1234 5678 9012 3456 shipped", // fails Luhn
      "Released on 2026-12-01 at 10:30",
      "Version 1.2.3 and build 4521",
      "Total: 1,234,567.89 USD",
      "Localhost is 127.0.0.1",
      "The patient was stable", // no label
      "GB12 ABCD 1234", // too short / bad checksum
      "Invoice 000-12-3456",
    ]) {
      expect(maskText(text)).toEqual({ text, counts: {} });
    }
  });
});

describe("scanning cases", () => {
  it("records type, case, field and count, never the values, and caps nothing small", () => {
    const scan = scanSamples(
      [
        sample("c1", { messages: [{ role: "user", content: "I'm bob@acme.test, call 415-555-0132" }] }),
        sample("c2", "No personal data here", { reference: "Mail ann@acme.test or ann2@acme.test" }),
        sample("c3", "Nothing"),
      ],
      new Date("2026-12-01T00:00:00Z"),
    );
    expect(scan).toEqual({
      status: "findings",
      scannedAt: new Date("2026-12-01T00:00:00Z"),
      totals: { email: 3, phone: 1 },
      casesAffected: 2,
      findings: [
        { type: "email", caseId: "c1", field: "input", count: 1 },
        { type: "phone", caseId: "c1", field: "input", count: 1 },
        { type: "email", caseId: "c2", field: "reference", count: 2 },
      ],
    });
    expect(JSON.stringify(scan)).not.toContain("acme.test");
    expect(scanSamples([sample("c3", "Nothing")]).status).toBe("clean");
  });

  it("masks nested strings without touching ids, tags or keys", () => {
    const { sample: masked } = maskSample(
      sample("bob@acme.test", { "bob@acme.test": "hi bob@acme.test" }, { tags: ["bob@acme.test"] }),
    );
    expect(masked.id).toBe("bob@acme.test");
    expect(masked.tags).toEqual(["bob@acme.test"]);
    expect(masked.input).toEqual({ "bob@acme.test": "hi [EMAIL]" });
  });

  it("caps stored findings and flags the rest", () => {
    const many = Array.from({ length: 510 }, (_, i) => sample(`c${i}`, `x${i}@acme.test`));
    const scan = scanSamples(many);
    expect(scan.findings).toHaveLength(500);
    expect(scan.truncated).toBe(true);
    expect(scan.totals.email).toBe(510);
  });

  it("summarises free text and settled states", () => {
    expect(scanTexts(["a@b.io", "call 415-555-0132"])).toEqual({ email: 1, phone: 1 });
    expect(describePiiTotals({ phone: 1, email: 2 })).toBe("Email addresses (2), Phone numbers (1)");
    expect(piiScanIsSettled(undefined)).toBe(false);
    expect(piiScanIsSettled(scanSamples([]))).toBe(true);
  });
});
