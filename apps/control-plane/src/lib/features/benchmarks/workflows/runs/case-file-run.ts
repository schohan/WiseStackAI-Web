import { modelReadsImages, type ImageInputFacts } from "../../../../model-image-input";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";

/** Every file id the cases attach, once each. */
export function caseFileIds(samples: readonly GoldenDatasetSample[]): string[] {
  return [...new Set(samples.flatMap((sample) => (sample.files ?? []).map((file) => file.fileId)))];
}

export function casesWithImages(samples: readonly GoldenDatasetSample[]): number {
  return samples.filter((sample) => (sample.files ?? []).some((file) => file.mimeType.startsWith("image/"))).length;
}

/** Why the run can't start because of its files, or null. Checked before any credit is spent. */
export function caseFileRunProblem(
  samples: readonly GoldenDatasetSample[],
  models: ReadonlyArray<ImageInputFacts & { displayName: string }>,
  missingFileIds: readonly string[],
): string | null {
  if (missingFileIds.length > 0) {
    const missing = new Set(missingFileIds);
    const affected = samples.filter((sample) => (sample.files ?? []).some((file) => missing.has(file.fileId))).length;
    return `${affected} ${affected === 1 ? "case uses a file" : "cases use files"} that ${affected === 1 ? "is" : "are"} no longer kept. Upload ${affected === 1 ? "it" : "them"} again or remove ${affected === 1 ? "that case" : "those cases"}.`;
  }
  const withImages = casesWithImages(samples);
  if (withImages === 0) return null;
  const blind = models.filter((model) => !modelReadsImages(model)).map((model) => model.displayName);
  if (blind.length === 0) return null;
  return `${withImages} ${withImages === 1 ? "case has an image" : "cases have images"}, and ${blind.join(", ")} ${blind.length === 1 ? "can't" : "can't"} read images. Remove ${blind.length === 1 ? "it" : "them"} from the benchmark or pick a model that reads images.`;
}

/** Cases as sent to the execution plane: each file carries a short-lived download link. */
export function samplesWithFileLinks(
  samples: GoldenDatasetSample[],
  urls: ReadonlyMap<string, string>,
): GoldenDatasetSample[] {
  return samples.map((sample) =>
    sample.files?.length
      ? { ...sample, files: sample.files.map((file) => ({ ...file, url: urls.get(file.fileId) })) }
      : sample,
  );
}
