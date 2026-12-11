/**
 * The pinned project prompt, rendered per case during a run. Slot rules live in
 * `prompt-template-render.ts`, which also checks the slots before a run starts.
 */
import { caseSlotValues, renderPromptTemplate, templateSlots } from "../../../../prompt-template-render";
import type { NormalizedRecord } from "./dataset-normalizer";

export interface PromptTemplate {
  templateId: string;
  version: number;
  body: string;
}

/** A case cannot fill a slot the pinned prompt uses. */
export class PromptRenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PromptRenderError";
  }
}

/** The run's prompt snapshot. Anything malformed means no template, the behaviour before prompts were pinned. */
export function parsePromptTemplate(raw: unknown): PromptTemplate | null {
  if (!raw || typeof raw !== "object") return null;
  const { body, version, templateId } = raw as Record<string, unknown>;
  if (typeof body !== "string" || !body.trim() || typeof version !== "number" || !Number.isInteger(version)) return null;
  return { templateId: typeof templateId === "string" ? templateId : "", version, body };
}

export function recordSlotValues(record: NormalizedRecord): Record<string, string> {
  return caseSlotValues({
    input: record.rawInput ?? record.input,
    context: record.rawContext ?? record.context,
  });
}

/** Fill every slot from the case, or throw when the case lacks one. */
export function renderForRecord(template: PromptTemplate, record: NormalizedRecord): string {
  const values = recordSlotValues(record);
  const missing = templateSlots(template.body).filter((slot) => values[slot] === undefined);
  if (missing.length > 0) {
    const listed = missing.map((slot) => `{{${slot}}}`).join(", ");
    throw new PromptRenderError(`The pinned prompt uses ${listed}, which this case does not provide.`);
  }
  return renderPromptTemplate(template.body, values);
}
