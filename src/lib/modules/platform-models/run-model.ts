/** Model identity stored on a run at dispatch time. */

export type RunModelRunner = "mock" | "live";

export interface RunModelSnapshot {
  requestedInferenceId: string | null;
  displayName: string | null;
  providerSlug: string | null;
  runner: RunModelRunner;
  servedModel?: string;
}

/** A sample run: no provider was called, so its scores, cost and latency are made up. */
export function isMockRun(snapshots: readonly Pick<RunModelSnapshot, "runner">[] | null | undefined): boolean {
  return Boolean(snapshots?.length) && snapshots!.every((item) => item.runner === "mock");
}

export const MODEL_NOT_RECORDED = "Model was not recorded";

export function formatRunModel(snapshot: RunModelSnapshot | null | undefined): string {
  if (!snapshot) return MODEL_NOT_RECORDED;
  if (snapshot.runner === "mock") {
    const name = snapshot.displayName?.trim();
    const id = snapshot.requestedInferenceId?.trim();
    if (name && id && name !== id) return `Mock runner (configured ${name}, ${id}, not called)`;
    const configured = name || id;
    if (configured) return `Mock runner (configured ${configured}, not called)`;
    return "Mock runner (no model called)";
  }
  const name = snapshot.displayName?.trim() || snapshot.requestedInferenceId?.trim();
  if (!name) return MODEL_NOT_RECORDED;
  const id = snapshot.requestedInferenceId?.trim();
  const idPart = id && id !== name ? ` (${id})` : "";
  const served = snapshot.servedModel?.trim();
  const servedPart = served && served !== id ? ` · served ${served}` : "";
  return `${name}${idPart}${servedPart}`;
}

export function formatRunModelList(snapshots: RunModelSnapshot[] | null | undefined): string {
  if (!snapshots || snapshots.length === 0) return MODEL_NOT_RECORDED;
  return snapshots.map((snapshot) => formatRunModel(snapshot)).join(", ");
}

/** Title for a catalog-selected model on an eval or matcher row. */
export function runModelTitle(
  snapshot: RunModelSnapshot | null | undefined,
  catalogName?: string | null,
): string {
  const fromSnapshot = snapshot?.displayName?.trim();
  if (fromSnapshot) return fromSnapshot;
  const fromCatalog = catalogName?.trim();
  if (fromCatalog) return fromCatalog;
  return "Unknown model";
}

/** Inference id, runner, and served id shown under the title. */
export function runModelDetail(
  snapshot: RunModelSnapshot | null | undefined,
  options?: { servedModel?: string | null; fallbackId?: string | null },
): string {
  const served = options?.servedModel?.trim() || snapshot?.servedModel?.trim() || "";
  if (!snapshot) {
    const fallback = options?.fallbackId?.trim();
    return fallback ? `Unknown model (${fallback})` : MODEL_NOT_RECORDED;
  }
  if (snapshot.runner === "mock") {
    const configured = snapshot.requestedInferenceId?.trim() || snapshot.displayName?.trim();
    return configured
      ? `Mock runner · ${configured} was not called`
      : "Mock runner · no model called";
  }
  const parts: string[] = [];
  const id = snapshot.requestedInferenceId?.trim();
  if (id) parts.push(id);
  if (served && served !== id) parts.push(`served ${served}`);
  if (parts.length > 0) return parts.join(" · ");
  const fallback = options?.fallbackId?.trim();
  return fallback ? `Unknown model (${fallback})` : MODEL_NOT_RECORDED;
}

export function distinctServedModel(
  ids: Array<string | null | undefined>,
  requestedInferenceId: string | null | undefined,
): string | undefined {
  const unique = [
    ...new Set(ids.map((id) => id?.trim()).filter((id): id is string => Boolean(id))),
  ];
  const extra = unique.filter((id) => id !== requestedInferenceId);
  if (extra.length === 0) return undefined;
  return extra.join(", ");
}
