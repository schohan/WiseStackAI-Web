/**
 * What a run of this dataset version can score and fill, for the Run step: worked out from the same
 * checks the run makes before it starts, for all its cases and for the first ones a quick check sends.
 */
import { criteriaDatasetProblem, extractionDatasetProblem, type DatasetField } from "../../../../dataset-task-types";
import { caseSlotValues } from "../../../../prompt-template-render";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { casesWithImages } from "./case-file-run";
import { limitCases, QUICK_CHECK_CASES } from "./run-profile";

export interface CaseRunFacts {
  cases: number;
  /** Why the dataset can't run at all, whatever it is scored on. */
  problem: string | null;
  /** Metrics that can't be scored here, with the reason. */
  blockedMetrics: Record<string, string>;
  /** How many cases fill each prompt blank. */
  slots: Record<string, number>;
  withImages: number;
}

export interface DatasetRunFacts {
  all: CaseRunFacts;
  quick: CaseRunFacts;
}

interface ScoredDataset {
  taskType?: string;
  fieldSchema?: DatasetField[];
  criteria?: string[];
}

function factsFor(dataset: ScoredDataset, samples: GoldenDatasetSample[]): CaseRunFacts {
  const fields = extractionDatasetProblem(dataset.fieldSchema, samples);
  const criteria = criteriaDatasetProblem(dataset.criteria, samples);
  const slots: Record<string, number> = {};
  for (const sample of samples) {
    for (const slot of Object.keys(caseSlotValues(sample))) slots[slot] = (slots[slot] ?? 0) + 1;
  }
  return {
    cases: samples.length,
    problem: dataset.taskType === "field_extraction" ? fields : null,
    blockedMetrics: {
      ...(fields ? { field_accuracy: fields, line_item_f1: fields } : {}),
      ...(criteria ? { rubric_score: criteria } : {}),
    },
    slots,
    withImages: casesWithImages(samples),
  };
}

export function datasetRunFacts(dataset: ScoredDataset, samples: GoldenDatasetSample[]): DatasetRunFacts {
  return { all: factsFor(dataset, samples), quick: factsFor(dataset, limitCases(samples, QUICK_CHECK_CASES)) };
}
