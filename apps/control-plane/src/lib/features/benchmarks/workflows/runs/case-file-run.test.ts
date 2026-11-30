import { describe, expect, it } from "vitest";
import { detectCaseFileType, parseCaseFiles } from "../../../golden-datasets/workflows/case-files/case-files";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { modelReadsImages } from "../../../../model-image-input";
import { safeFileName } from "../../../../modules/file-storage/safe-file-name";
import { caseFileIds, caseFileRunProblem, samplesWithFileLinks } from "./case-file-run";

const FILE_A = "6b0c7f93b3baa4de8e21d4fa";
const FILE_B = "6b0c7f93b3baa4de8e21d4fb";

function sample(id: string, files?: GoldenDatasetSample["files"]): GoldenDatasetSample {
  return { id, kind: "text_generation", input: "Total?", expected: { type: "equals", value: "12.50" }, environment: {}, metadata: {}, tags: [], ...(files ? { files } : {}) };
}

const receipt = sample("r1", [{ fileId: FILE_A, name: "r.png", mimeType: "image/png" }]);

describe("case files in runs", () => {
  it("collects file ids once and adds download links", () => {
    const samples = [receipt, sample("r2", [{ fileId: FILE_A, name: "r.png", mimeType: "image/png" }]), sample("t1")];
    expect(caseFileIds(samples)).toEqual([FILE_A]);
    const linked = samplesWithFileLinks(samples, new Map([[FILE_A, "https://files/a"]]));
    expect(linked[0].files?.[0].url).toBe("https://files/a");
    expect(linked[2]).toBe(samples[2]);
  });

  it("stops when a file is gone or a model can't read images", () => {
    const vision = { displayName: "Vision Model", capabilities: ["Vision"] };
    const text = { displayName: "Text Model", capabilities: ["Text-to-text"] };
    expect(caseFileRunProblem([receipt], [vision], [])).toBeNull();
    expect(caseFileRunProblem([receipt], [vision, text], [])).toMatch(/1 case has an image, and Text Model can't read images/);
    expect(caseFileRunProblem([receipt], [vision], [FILE_A])).toMatch(/1 case uses a file that is no longer kept/);
    expect(caseFileRunProblem([sample("t1")], [text], [])).toBeNull();
  });
});

describe("case file helpers", () => {
  it("knows image models from modalities or the Vision label", () => {
    expect(modelReadsImages({ artificialAnalysis: { inputModalities: ["text", "image"] } })).toBe(true);
    expect(modelReadsImages({ inputModalities: ["Image"] })).toBe(true);
    expect(modelReadsImages({ capabilities: ["Vision"] })).toBe(true);
    expect(modelReadsImages({ capabilities: ["Text-to-text"], inputModalities: ["text"] })).toBe(false);
  });

  it("detects file types from their bytes, not their names", () => {
    expect(detectCaseFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(detectCaseFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectCaseFileType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(detectCaseFileType(Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("image/webp");
    expect(detectCaseFileType(Buffer.from("<html>"))).toBeNull();
  });

  it("validates case file references", () => {
    expect(parseCaseFiles([{ fileId: FILE_B, name: "b.pdf", mimeType: "application/pdf", url: "x" }])).toEqual([
      { fileId: FILE_B, name: "b.pdf", mimeType: "application/pdf" },
    ]);
    expect(parseCaseFiles([{ fileId: "nope", mimeType: "image/png" }])).toHaveProperty("error");
    expect(parseCaseFiles([{ fileId: FILE_B, mimeType: "text/html" }])).toHaveProperty("error");
  });

  it("keeps file names inside the storage folder", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("..\\..\\x.png")).toBe("x.png");
    expect(safeFileName("receipt (1).png")).toBe("receipt _1_.png");
    expect(safeFileName("...")).toBe("file");
  });
});
