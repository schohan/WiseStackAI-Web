import { canonicalizeCapabilityLabel } from "./registry-capabilities";

export interface DiscoveryTask {
  id: string;
  label: string;
  rules: string[][];
}

export interface DiscoveryCategory {
  id: string;
  label: string;
  description: string;
  published: boolean;
  tasks: DiscoveryTask[];
}

function task(id: string, label: string, ...capabilities: string[]): DiscoveryTask {
  return { id, label, rules: capabilities.map((capability) => [capability]) };
}

function category(id: string, label: string, description: string, tasks: DiscoveryTask[]): DiscoveryCategory {
  return { id, label, description, published: true, tasks };
}

export const DEFAULT_DISCOVERY_CATEGORIES: DiscoveryCategory[] = [
  category("search-rag", "Search & RAG", "Find relevant sources and answer from them.", [
    task("embeddings", "Embeddings", "Embedding"),
    task("reranking", "Reranking", "Reranking"),
    task("grounded-qa", "Grounded Q&A", "Grounded Q&A"),
  ]),
  category("chat-text", "Chat & Text Generation", "Build assistants and work with text.", [
    task("chat", "Chat", "Chat"),
    task("writing", "Writing", "Text-to-text"),
    task("summarization", "Summarization", "Summarization"),
    task("translation", "Translation", "Translation"),
  ]),
  category("classification-extraction", "Classification & Extraction", "Label text and extract useful data.", [
    task("classification", "Classify text", "Text Classification", "Sentiment Analysis", "Zero Shot Classification"),
    task("entities", "Extract entities", "Named Entity Recognition", "Token Classification"),
    task("structured-extraction", "Extract structured data", "Structured Extraction", "Information Extraction"),
    { id: "structured-output", label: "Structured text output", rules: [["Text-to-text", "Structured outputs"]] },
  ]),
  category("documents", "Document Processing", "Read documents and extract their contents.", [
    { id: "read-documents", label: "Read documents", rules: [["Document input", "Text-to-text"]] },
    task("ocr", "OCR", "OCR", "Optical Character Recognition"),
    task("parse", "Parse documents", "Document Parsing", "PDF Parsing"),
    task("fields", "Extract tables and fields", "Table Extraction", "Document Field Extraction"),
  ]),
  category("coding-agents", "Coding & Agents", "Write code and automate workflows.", [
    task("code", "Generate code", "Code"),
    task("sql", "Generate SQL", "SQL Generation", "Text To SQL", "Text2sql"),
    task("tools", "Call tools", "Function calling / Tools"),
  ]),
  category("image-video", "Image & Video", "Analyze, generate, or edit images and video.", [
    task("analyze", "Analyze", "Vision", "Video understanding", "Object Detection", "Image Classification", "Visual Question Answering"),
    task("generate", "Generate", "Text-to-image", "Text-to-video", "Image-to-video"),
    task("edit", "Edit", "Image editing", "Video Editing"),
  ]),
  category("speech-audio", "Speech & Audio", "Work with voice and audio recordings.", [
    task("transcribe", "Transcribe speech", "Speech-to-text"),
    task("speech", "Generate speech", "Text-to-speech"),
    task("translate", "Translate speech", "Speech Translation"),
  ]),
  category("safety-privacy", "Safety & Privacy", "Moderate content and protect personal information.", [
    task("moderation", "Moderate content", "Content Moderation", "Toxicity Detection"),
    task("guardrails", "Screen prompts", "Guardrails", "Prompt Safety", "Prompt Injection Detection"),
    task("pii", "Detect or redact PII", "PII Detection", "PII Redaction"),
  ]),
];

export function discoveryCapabilityKey(label: string): string {
  return canonicalizeCapabilityLabel(label).toLowerCase();
}

export function matchingDiscoveryRules(tasks: readonly DiscoveryTask[], capabilities: readonly string[]) {
  const available = new Set(capabilities.map(discoveryCapabilityKey));
  return tasks.flatMap((entry) =>
    entry.rules
      .filter((rule) => rule.length > 0 && rule.every((label) => available.has(discoveryCapabilityKey(label))))
      .map((rule) => ({ task: entry.label, rule })),
  );
}

export function matchesDiscoveryTasks(tasks: readonly DiscoveryTask[], capabilities: readonly string[]): boolean {
  return matchingDiscoveryRules(tasks, capabilities).length > 0;
}
