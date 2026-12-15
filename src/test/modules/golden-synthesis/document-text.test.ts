import { describe, expect, it } from "vitest";
import { extractDocumentText } from "../../../lib/features/golden-synthesis/workflows/synthesis/document-text";
import { docxWith, pdfWith } from "../../helpers/document-fixtures";

describe("extractDocumentText", () => {
  it("reads the text of a PDF", async () => {
    expect(await extractDocumentText(pdfWith("Refunds take 14 days."), "application/pdf", "policy.pdf")).toBe("Refunds take 14 days.");
  });

  it("reads DOCX paragraphs, by mime type or by name", async () => {
    const docx = docxWith(["Refund policy", "Refunds take 14 days."]);
    expect(await extractDocumentText(docx, undefined, "policy.docx")).toBe("Refund policy\n\nRefunds take 14 days.");
  });

  it("reads anything else as UTF-8 text", async () => {
    expect(await extractDocumentText(Buffer.from("  Plain notes.\n"), "text/plain", "notes.txt")).toBe("Plain notes.");
  });
});
