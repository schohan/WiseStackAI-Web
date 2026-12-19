import {
  DATASET_FAMILIES,
  type DatasetFamily,
  type DatasetQuestionType,
  type DatasetReviewStatus,
  type DatasetSourceDialect,
  type DatasetTurnMode,
  type GoldenDatasetSample,
  type JsonValue,
} from "./golden-dataset.schema";

export const SMOKE_ROW_LIMIT = 20;
/** Below this, a difference between models is chance. */
const FEW_CASES = 10;
const DOMINANT_TAG_SHARE = 0.8;

const FAMILY_BY_KIND: Record<GoldenDatasetSample["kind"], DatasetFamily> = {
  text_generation: "generation",
  chat: "generation",
  structured_output: "generation",
  rag: "rag",
  agent: "agent",
  retrieval: "retrieval",
};

export interface DatasetProfile {
  family: DatasetFamily;
  turnMode: DatasetTurnMode;
  sourceDialect: DatasetSourceDialect;
  reviewStatus: DatasetReviewStatus;
  warnings: string[];
}

export class DatasetProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatasetProfileError";
  }
}

function passageText(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const content = row.content ?? row.text ?? row.context;
  if (typeof content !== "string" || !content.trim()) return null;
  const source = row.source ?? row.title ?? row.id;
  return typeof source === "string" && source.trim() ? `[${source}] ${content.trim()}` : content.trim();
}

function passages(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(passageText).filter((item): item is string => Boolean(item));
}

function referenceFromExpected(sample: GoldenDatasetSample): string | undefined {
  if (sample.reference?.trim()) return sample.reference.trim();
  const expected = sample.expected;
  if (!expected || expected.type !== "equals") return undefined;
  const value = expected.value;
  if (typeof value === "string" && value.trim()) return value.trim();
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const text = (value as { text?: JsonValue }).text;
    if (typeof text === "string" && text.trim()) return text.trim();
  }
  return undefined;
}

/** Copy nested RAG passages onto the typed fields without dropping the original shape. */
export function presentSample(sample: GoldenDatasetSample): GoldenDatasetSample {
  const context = sample.context;
  const nestedReference =
    context && typeof context === "object" && !Array.isArray(context)
      ? passages((context as { reference_contexts?: unknown }).reference_contexts)
      : [];
  const referenceContexts = sample.referenceContexts?.length
    ? sample.referenceContexts
    : nestedReference;
  const reference = referenceFromExpected(sample);
  return {
    ...sample,
    ...(reference ? { reference } : {}),
    ...(referenceContexts.length ? { referenceContexts } : {}),
  };
}

function rowFamily(sample: GoldenDatasetSample): DatasetFamily {
  if (sample.expectedTools && sample.expectedTools.length > 0) return "agent";
  if (sample.scenario?.trim() || (sample.expectedOutcome?.trim() && sample.kind !== "agent")) return "conversation";
  if (sample.expectedLabels && Object.keys(sample.expectedLabels).length > 0) return "safety";
  return FAMILY_BY_KIND[sample.kind];
}

function rowTurnMode(sample: GoldenDatasetSample): DatasetTurnMode {
  if (rowFamily(sample) === "conversation") return "multi";
  if (Array.isArray(sample.input) && sample.input.length > 1) return "multi";
  if (sample.observation?.turns && sample.observation.turns.length > 1) return "multi";
  return "single";
}

export function profileSamples(samples: GoldenDatasetSample[]): DatasetProfile {
  if (samples.length === 0) {
    throw new DatasetProfileError("Dataset must contain at least one test case");
  }
  const families = new Set(samples.map(rowFamily));
  const turns = new Set(samples.map(rowTurnMode));
  if (families.size !== 1) {
    throw new DatasetProfileError(
      `Dataset mixes families (${[...families].join(", ")}). One family is required.`,
    );
  }
  if (turns.size !== 1) {
    throw new DatasetProfileError("Dataset mixes single-turn and multi-turn rows");
  }
  const family = [...families][0];
  const turnMode = [...turns][0];
  const dialects = new Set(
    samples.map((sample) => sample.sourceDialect).filter((dialect): dialect is DatasetSourceDialect => Boolean(dialect)),
  );
  if (dialects.size > 1) {
    throw new DatasetProfileError("Dataset mixes import dialects");
  }
  const sourceDialect = [...dialects][0] ?? "wisestack";
  const reviewStatus: DatasetReviewStatus = sourceDialect === "wisestack" ? "reviewed" : "unreviewed";
  return {
    family,
    turnMode,
    sourceDialect,
    reviewStatus,
    warnings: datasetQualityWarnings(samples, reviewStatus),
  };
}

export function datasetQualityWarnings(
  samples: GoldenDatasetSample[],
  reviewStatus: DatasetReviewStatus = "reviewed",
): string[] {
  const warnings: string[] = [];
  if (samples.length > 0 && samples.length < SMOKE_ROW_LIMIT) {
    const caseCount = samples.length === 1 ? "1 case" : `${samples.length} cases`;
    const limit = samples.length < FEW_CASES ? ` Results from ${caseCount} can't tell models apart.` : "";
    warnings.push(
      `This dataset has ${caseCount}.${limit} You can run the benchmark for a quick check. For a more reliable model comparison, aim for about 100 examples across the kinds of cases you expect, or a few hundred for a release decision.`,
    );
  }
  const tagged = samples.filter((sample) => sample.questionType);
  if (tagged.length > 0) {
    const counts = new Map<DatasetQuestionType, number>();
    for (const sample of tagged) {
      const type = sample.questionType as DatasetQuestionType;
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    for (const [type, count] of counts) {
      if (count / tagged.length >= DOMINANT_TAG_SHARE) {
        warnings.push(`Question type "${type}" is ${Math.round((count / tagged.length) * 100)}% of tagged cases.`);
      }
    }
  }
  const unchecked = unreviewedCaseCount(samples);
  if (unchecked > 0) {
    const cases = unchecked === 1 ? "1 case still has" : `${unchecked} cases still have`;
    warnings.push(`${cases} model pre-filled answers that nobody has checked. Label them first, or models are scored against unchecked answers.`);
  }
  if (reviewStatus === "unreviewed") {
    warnings.push("This import has not been reviewed. A run is allowed and will be labeled unreviewed.");
  }
  return warnings;
}

/** Cases a model pre-filled that a person has not checked (`reviewed: false`). */
export function unreviewedCaseCount(samples: ReadonlyArray<{ reviewed?: boolean }>): number {
  return samples.filter((sample) => sample.reviewed === false).length;
}

export function retrieverMetricsAvailable(samples: GoldenDatasetSample[]): boolean {
  const lists = samples
    .map((sample) => sample.observation?.retrievedContexts)
    .filter((list): list is string[] => Array.isArray(list) && list.length > 0);
  if (lists.length < 2) return false;
  const first = JSON.stringify(lists[0]);
  return lists.some((list) => JSON.stringify(list) !== first);
}

export function isDatasetFamily(value: string): value is DatasetFamily {
  return (DATASET_FAMILIES as readonly string[]).includes(value);
}
