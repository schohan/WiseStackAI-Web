/**
 * Images and PDF pages attached to cases. Vision models receive them as message parts.
 *
 * There is no OCR: reading the document is part of what users test. Each file is read from
 * storage once per run and inlined as a data URL, so providers never reach our storage.
 */
import type { ChatMessage, ContentPart } from "../../../../modules/inference/chat-completion";
import type { CaseFileRef } from "./dataset-normalizer";
import { InferenceError } from "./inference-error";

export const MAX_CASE_FILE_BYTES = 20 * 1024 * 1024;

/** Reads a case file's bytes from storage, or null when it is no longer kept. */
export type ReadCaseFile = (fileId: string) => Promise<Buffer | null>;

/** OpenAI-style content part; OpenRouter and OpenAI-compatible servers accept both shapes. */
export function filePart(file: CaseFileRef, dataUrl: string): ContentPart {
  return file.mimeType.startsWith("image/")
    ? { type: "image_url", image_url: { url: dataUrl } }
    : { type: "file", file: { filename: file.name, file_data: dataUrl } };
}

/** Add the files to the case's user message (the last one), after its text. */
export function attachParts(messages: ChatMessage[], parts: ContentPart[]): ChatMessage[] {
  if (parts.length === 0) return messages;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (message.role !== "user") continue;
    const text = typeof message.content === "string" ? message.content : "";
    const content: ContentPart[] = [...(text ? [{ type: "text", text }] : []), ...parts];
    return [...messages.slice(0, index), { ...message, content }, ...messages.slice(index + 1)];
  }
  return [...messages, { role: "user", content: parts }];
}

/** Reads each file once per run, however many models and repeats use it. A failed read is tried again. */
export class CaseFileCache {
  private readonly dataUrls = new Map<string, Promise<string>>();

  constructor(private readonly read: ReadCaseFile) {}

  async partsFor(files: CaseFileRef[]): Promise<ContentPart[]> {
    const parts: ContentPart[] = [];
    for (const file of files) {
      const key = file.fileId ?? file.name;
      let pending = this.dataUrls.get(key);
      if (!pending) {
        pending = this.load(file);
        this.dataUrls.set(key, pending);
        pending.catch(() => this.dataUrls.delete(key));
      }
      parts.push(filePart(file, await pending));
    }
    return parts;
  }

  private async load(file: CaseFileRef): Promise<string> {
    if (!file.fileId) throw new InferenceError(`${file.name} has no stored file`, true);
    let data: Buffer | null;
    try {
      data = await this.read(file.fileId);
    } catch (error) {
      throw new InferenceError(`could not read ${file.name}: ${error instanceof Error ? error.message : String(error)}`, false);
    }
    if (!data) throw new InferenceError(`${file.name} is no longer kept`, true);
    if (data.length > MAX_CASE_FILE_BYTES) {
      throw new InferenceError(`${file.name} is larger than ${MAX_CASE_FILE_BYTES / (1024 * 1024)} MB`, true);
    }
    return `data:${file.mimeType};base64,${data.toString("base64")}`;
  }
}
