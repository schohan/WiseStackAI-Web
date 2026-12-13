import mammoth from "mammoth";
import { extractText as extractPdfText, getDocumentProxy } from "unpdf";

/** Plain text from an uploaded source document: PDF, DOCX, or anything else read as UTF-8. */
export async function extractDocumentText(data: Buffer, mimeType: string | undefined, name: string): Promise<string> {
  const mime = (mimeType ?? "").toLowerCase();
  const lower = name.toLowerCase();
  if (mime.includes("pdf") || lower.endsWith(".pdf")) {
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const { text } = await extractPdfText(pdf, { mergePages: false });
    return text.join("\n").trim();
  }
  if (mime.includes("wordprocessingml") || lower.endsWith(".docx")) {
    const { value } = await mammoth.extractRawText({ buffer: data });
    return value.trim();
  }
  return data.toString("utf8").trim();
}
