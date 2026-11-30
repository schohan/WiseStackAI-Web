import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import { datasetQualityWarnings } from "../../../golden-datasets/workflows/datasets/dataset-profile";
import { extractionPromptFor, imageDraftSample } from "./image-prefill";

const fields = [
  { name: "merchant", type: "text" as const },
  { name: "total", type: "money" as const },
  { name: "line_items", type: "list" as const },
];

describe("image pre-fill", () => {
  it("reuses the dataset's own instruction, or writes one from the fields", () => {
    expect(extractionPromptFor(fields, [{ a: 1 }, "Read this receipt."])).toBe("Read this receipt.");
    expect(extractionPromptFor(fields)).toBe(
      "Extract the merchant, total and line items from this document. Return JSON with the keys merchant, total, line_items.",
    );
  });

  it("turns a draft into an unreviewed extraction case that passes dataset validation", () => {
    const file = { fileId: "6b0c7f93b3baa4de8e21d4fa", name: "r1.png", mimeType: "image/png" };
    const sample = imageDraftSample(
      { input: "Read this receipt.", expected_output: "", source_file: "r1.png", context: undefined, document_id: file.fileId, extracted_fields: { total: "$4.00" } },
      "job1:1",
      file,
      { jobId: "job1" },
    );
    expect(sample).toMatchObject({
      kind: "structured_output",
      input: "Read this receipt.",
      expected: { type: "equals", value: { total: "$4.00" } },
      files: [file],
      reviewed: false,
      sourceFile: "r1.png",
    });
    // The commit route re-parses drafts; the flag and file must survive it.
    const [parsed] = GoldenDatasetService.parseSamples([sample], "json");
    expect(parsed.reviewed).toBe(false);
    expect(parsed.files).toEqual([file]);
    expect(datasetQualityWarnings([parsed, { ...parsed, id: "b", reviewed: undefined }])).toContainEqual(
      expect.stringContaining("1 case still has model pre-filled answers"),
    );
  });

  it("drops a reviewed flag of true, since absent already means reviewed", () => {
    const [parsed] = GoldenDatasetService.parseSamples(
      [{ id: "a", kind: "structured_output", input: "x", expected: { type: "equals", value: {} }, environment: {}, metadata: {}, tags: [], reviewed: true }],
      "json",
    );
    expect("reviewed" in parsed).toBe(false);
  });
});
