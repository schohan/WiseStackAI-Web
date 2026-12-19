import { BENCHMARK_SCENARIO_SEEDS } from "../../../../../modules/benchmark-scenarios/benchmark-scenario.catalog";
import type { DatasetField, DatasetTaskType } from "../../../../../dataset-task-types";
import {
  DatasetFormatError,
  type GoldenDatasetSample,
} from "../golden-dataset.schema";

export interface SampleCatalogEntry {
  id: string;
  scenarioId: string;
  title: string;
  description: string;
  sampleCount: number;
  format: "json";
  evaluationCriteria: string[];
  category: string;
  /** Document samples set these; curated text samples infer the task type from their rows. */
  taskType?: DatasetTaskType;
  fieldSchema?: DatasetField[];
  /** Cases carry images bundled with the app, uploaded to the organisation's storage on import. */
  hasFiles?: boolean;
}

/**
 * A bundled sample file: `{ "bundled": "receipt-01.png", "mimeType": "image/png" }` in a row's
 * `files`, replaced by a stored case file when the sample is imported.
 */
export interface BundledFileRef {
  bundled: string;
  mimeType: string;
}

interface DocumentSampleFile {
  id: string;
  title: string;
  description: string;
  category: string;
  taskType: DatasetTaskType;
  fieldSchema?: DatasetField[];
  evaluationCriteria: string[];
  samples: GoldenDatasetSample[];
}

const documentSamples = import.meta.glob<DocumentSampleFile>("./documents/*.json", { eager: true, import: "default" });
const bundledImages = import.meta.glob<string>("./documents/files/*.png", { query: "?inline", import: "default" });

const DOCUMENT_SAMPLES = Object.values(documentSamples);

/** Receipt, invoice and image Q&A samples: their cases have images. */
export const DOCUMENT_SAMPLE_CATALOG: SampleCatalogEntry[] = DOCUMENT_SAMPLES.map((sample) => ({
  id: sample.id,
  scenarioId: sample.id,
  title: sample.title,
  description: sample.description,
  sampleCount: sample.samples.length,
  format: "json",
  evaluationCriteria: sample.evaluationCriteria,
  category: sample.category,
  taskType: sample.taskType,
  ...(sample.fieldSchema ? { fieldSchema: sample.fieldSchema } : {}),
  hasFiles: true,
}));

/** The image bytes for a bundled sample file. */
export async function loadBundledFile(name: string): Promise<Buffer> {
  const load = bundledImages[`./documents/files/${name}`];
  if (!load) throw new DatasetFormatError(`Sample file not bundled: ${name}`);
  const dataUrl = await load();
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

const sampleLoaders = import.meta.glob<{ default: GoldenDatasetSample[] }>(
  "./samples/*.json",
);

/**
 * Scenarios with their own curated sample. Scenarios that runs can't call yet have none, and
 * scenarios about images use the bundled document samples instead.
 */
const DOCUMENT_SAMPLE_SCENARIOS = new Set(["DOCUMENT_EXTRACTION", "IMAGE_UNDERSTANDING"]);
const SAMPLED_SCENARIOS = BENCHMARK_SCENARIO_SEEDS.filter(
  (scenario) => scenario.runsSupported !== false && !DOCUMENT_SAMPLE_SCENARIOS.has(scenario.id),
);
const SCENARIO_IDS = SAMPLED_SCENARIOS.map((s) => s.id);

function pathForScenarioId(id: string): string {
  return `./samples/${id}.json`;
}

/** Curated sample datasets (one per benchmark scenario). */
export const CURATED_SAMPLE_CATALOG: SampleCatalogEntry[] =
  SAMPLED_SCENARIOS.map((scenario) => {
    const key = pathForScenarioId(scenario.id);
    if (!Object.prototype.hasOwnProperty.call(sampleLoaders, key)) {
      throw new Error(
        `sample-catalog: missing JSON for scenario ${scenario.id} (expected ${key})`,
      );
    }
    return {
      id: scenario.id,
      scenarioId: scenario.id,
      title: `${scenario.title} — Sample`,
      description:
        scenario.goldenDatasetRequirements?.trim() ||
        scenario.description,
      sampleCount: 12,
      format: "json",
      evaluationCriteria: scenario.evalMetrics.slice(0, 4),
      category: scenario.category,
    };
  });

/** Every sample the gallery offers. */
export const SAMPLE_DATASET_CATALOG: SampleCatalogEntry[] = [...CURATED_SAMPLE_CATALOG, ...DOCUMENT_SAMPLE_CATALOG];

export function isValidSampleId(id: string): boolean {
  return SCENARIO_IDS.includes(id) || DOCUMENT_SAMPLES.some((sample) => sample.id === id);
}

export function getCatalogEntry(sampleId: string): SampleCatalogEntry | null {
  return SAMPLE_DATASET_CATALOG.find((e) => e.id === sampleId) ?? null;
}

export async function loadSampleRows(
  sampleId: string,
): Promise<GoldenDatasetSample[]> {
  if (!isValidSampleId(sampleId)) {
    throw new DatasetFormatError(`Unknown sample id: ${sampleId}`);
  }
  const document = DOCUMENT_SAMPLES.find((sample) => sample.id === sampleId);
  if (document) return document.samples;
  const key = pathForScenarioId(sampleId);
  const load = sampleLoaders[key];
  if (!load) {
    throw new DatasetFormatError(`Sample file not registered: ${sampleId}`);
  }
  const mod = await load();
  const rows = mod.default;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new DatasetFormatError(`Sample ${sampleId} must be a non-empty array`);
  }
  return rows;
}

export async function loadSamplePreview(
  sampleId: string,
  limit: number,
): Promise<GoldenDatasetSample[]> {
  const rows = await loadSampleRows(sampleId);
  return rows.slice(0, Math.max(0, limit));
}

/**
 * Rows with their bundled files stored for the organisation. Each bundled name is uploaded once,
 * however many rows use it.
 */
export async function materializeBundledFiles(
  rows: GoldenDatasetSample[],
  upload: (name: string, data: Buffer) => Promise<{ fileId: string; name: string; mimeType: string }>,
): Promise<GoldenDatasetSample[]> {
  const stored = new Map<string, Promise<{ fileId: string; name: string; mimeType: string }>>();
  const store = (name: string) => {
    let pending = stored.get(name);
    if (!pending) {
      pending = loadBundledFile(name).then((data) => upload(name, data));
      stored.set(name, pending);
    }
    return pending;
  };
  return Promise.all(
    rows.map(async (row) => {
      const files = (row.files ?? []) as unknown as Array<BundledFileRef | NonNullable<GoldenDatasetSample["files"]>[number]>;
      if (!files.some((file) => "bundled" in file)) return row;
      const resolved = await Promise.all(files.map((file) => ("bundled" in file ? store(file.bundled) : Promise.resolve(file))));
      return { ...row, files: resolved };
    }),
  );
}
