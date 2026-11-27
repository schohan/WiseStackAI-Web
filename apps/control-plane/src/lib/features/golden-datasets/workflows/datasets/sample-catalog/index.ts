import { EVALUATION_SCENARIO_SEEDS } from "../../../../../modules/evaluation-scenarios/evaluation-scenario.catalog";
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
}

const sampleLoaders = import.meta.glob<{ default: GoldenDatasetSample[] }>(
  "./samples/*.json",
);

const SCENARIO_IDS = EVALUATION_SCENARIO_SEEDS.map((s) => s.id);

function pathForScenarioId(id: string): string {
  return `./samples/${id}.json`;
}

/** Curated sample datasets (one per evaluation scenario). */
export const SAMPLE_DATASET_CATALOG: SampleCatalogEntry[] =
  EVALUATION_SCENARIO_SEEDS.map((scenario) => {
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

export function isValidSampleId(id: string): boolean {
  return SCENARIO_IDS.includes(id);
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
