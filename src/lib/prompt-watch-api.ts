import type { DriftAlertView } from "./drift-alerts";
import type { DriftScheduleView } from "./drift-schedule";
import { formatPer1MPrice } from "./find/model-pricing";
import { heldBackNote, nextRunAt, runsPerMonth, strictest, type RunFrequency, type RunLimit } from "./run-frequency";

/** Browser calls for drift watches on a comparison's model choice. */

export type PromptCheckStatus = "queued" | "running" | "same" | "changed" | "failed" | "skipped";

export interface PromptWatchView {
  id: string;
  projectId: string;
  quickCompareId: string;
  choiceName: string;
  model: { inferenceId: string; displayName: string; providerSlug: string };
  baseline: { text: string; capturedAt: string; source: "comparison" | "check"; embeddingModel?: string };
  similarityThreshold: number;
  enabled: boolean;
  /** How often the answer check runs; null follows the organization's schedule. */
  frequency: RunFrequency | null;
  lastScheduledAt: string | null;
  lastCheck: {
    id: string;
    status: PromptCheckStatus;
    trigger: "manual" | "scheduled";
    queuedAt: string;
    finishedAt: string | null;
    creditsCharged: number;
    text: string | null;
    similarity: number | null;
    errorMessage: string | null;
    refunded: boolean;
    /** Set once this check's answer became the baseline. */
    acceptedAt: string | null;
  } | null;
  newModels: {
    enabled: boolean;
    since: string;
    lastScanAt: string | null;
    found: FoundNewModelView[];
  } | null;
  openAlert: {
    id: string;
    status: string;
    message: string;
    detectedAt: string;
    outputComparison: { baselineText: string; latestText: string; similarity: number; threshold: number } | null;
  } | null;
  updatedAt: string;
}

export interface FoundNewModelView {
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  price: number | null;
  chosenPrice: number | null;
  foundAt: string;
}

export interface PromptWatchAccess {
  featureEnabled: boolean;
  canView: boolean;
  canConfigure: boolean;
  creditsPerCheck: number;
  canConfigureApproved: boolean;
  canSettleAlerts: boolean;
  canEditSchedule: boolean;
  /** The fastest an answer check may repeat, and who set that. */
  limit: RunLimit;
  /** What an answer check with no frequency of its own follows. */
  orgSchedule: "daily" | "weekly";
}

/** A model choice nobody has turned a watch on for. */
export interface UnwatchedChoiceView {
  quickCompareId: string;
  choiceName: string;
  model: PromptWatchView["model"];
}

/** Everything the project's Watches page lists, except the approved models themselves. */
export interface ProjectWatchesView {
  watches: PromptWatchView[];
  unwatched: UnwatchedChoiceView[];
  approvedAlerts: DriftAlertView[];
  /** Null until the organization turns its first watch on. */
  schedule: DriftScheduleView | null;
  access: PromptWatchAccess;
}

/** Why the watch can't be read: drift monitoring is off, or the member may not see drift data. */
export class PromptWatchUnavailableError extends Error {
  constructor(message: string, readonly code: "FEATURE_DISABLED" | "FORBIDDEN") {
    super(message);
    this.name = "PromptWatchUnavailableError";
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (res.status === 403) {
    // Drift monitoring off for the org, or no permission for drift data (any other 403 code).
    const code = data.code === "FEATURE_DISABLED" ? "FEATURE_DISABLED" : "FORBIDDEN";
    throw new PromptWatchUnavailableError(data.error ?? "Drift watches aren't available", code);
  }
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data;
}

const base = (orgId: string, matchId: string) => `/api/orgs/${orgId}/quick-compare/${matchId}/watch`;
const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export function fetchComparisonWatch(orgId: string, matchId: string) {
  return call<{ watch: PromptWatchView | null; access: PromptWatchAccess; schedule: DriftScheduleView | null }>(base(orgId, matchId));
}

export function setComparisonWatch(orgId: string, matchId: string, input: { enabled: boolean; similarityThreshold?: number; frequency?: RunFrequency | null }) {
  return call<{ watch: PromptWatchView; access: PromptWatchAccess }>(base(orgId, matchId), { ...json(input), method: "PUT" });
}

export function setNewModelWatch(orgId: string, matchId: string, on: boolean) {
  return call<{ watch: PromptWatchView; access: PromptWatchAccess }>(base(orgId, matchId), { ...json({ newModels: on }), method: "PUT" });
}

export function dismissNewModel(orgId: string, matchId: string, inferenceId: string) {
  return call<{ watch: PromptWatchView; access: PromptWatchAccess }>(`${base(orgId, matchId)}/dismiss-model`, json({ inferenceId }));
}

export function checkComparisonWatch(orgId: string, matchId: string, input: { mockScenario?: string } = {}) {
  return call<{ watch: PromptWatchView; access: PromptWatchAccess }>(`${base(orgId, matchId)}/check`, json(input));
}

export function acceptComparisonWatch(orgId: string, matchId: string) {
  return call<{ watch: PromptWatchView; access: PromptWatchAccess }>(`${base(orgId, matchId)}/accept`, json({}));
}

export function listProjectPromptWatches(orgId: string, projectId: string) {
  return call<ProjectWatchesView>(`/api/orgs/${orgId}/projects/${projectId}/prompt-watches`);
}

/** How often a watch's answer check really runs, when it is next due, and why it is slower than set. */
export function answerCheckSchedule(
  watch: Pick<PromptWatchView, "frequency" | "lastScheduledAt"> | null,
  access: Pick<PromptWatchAccess, "limit" | "orgSchedule">,
): { frequency: RunFrequency; nextAt: Date | null; heldBack: string | null } {
  const chosen = watch?.frequency ?? access.orgSchedule;
  return {
    frequency: strictest(chosen, access.limit.fastest),
    // Never checked on schedule: due on the scheduler's next pass.
    nextAt: watch?.lastScheduledAt ? nextRunAt(watch.lastScheduledAt, chosen, access.limit.fastest) : null,
    heldBack: heldBackNote(chosen, access.limit, watch?.frequency ? "Chosen" : "Organization schedule"),
  };
}

/** "3 answer checks, about 90 credits a month", or that nothing paid runs. */
export function answerCheckCostLabel(
  watches: readonly (Pick<PromptWatchView, "enabled" | "frequency" | "lastScheduledAt"> | null)[],
  access: Pick<PromptWatchAccess, "limit" | "orgSchedule" | "creditsPerCheck">,
): string {
  const on = watches.filter((watch) => watch?.enabled);
  if (on.length === 0) return "no paid checks on";
  const credits = on.reduce(
    (sum, watch) => sum + access.creditsPerCheck * runsPerMonth(answerCheckSchedule(watch, access).frequency),
    0,
  );
  return `${on.length} answer ${on.length === 1 ? "check" : "checks"}, about ${credits.toLocaleString()} credits a month`;
}

/** One line on what the last check found, for a status chip. */
export function lastCheckLabel(watch: PromptWatchView): string {
  const check = watch.lastCheck;
  if (!watch.enabled) return "Off";
  if (!check) return "Not checked yet";
  switch (check.status) {
    case "queued":
      return "Check queued";
    case "running":
      return "Checking…";
    case "same":
      return "No change";
    case "changed":
      return check.acceptedAt ? "New baseline accepted" : "Answer changed";
    case "skipped":
      return "Check skipped";
    case "failed":
      return "Check failed";
  }
}

/** The badge tone for `lastCheckLabel`. */
export function lastCheckTone(watch: PromptWatchView | null): "success" | "warning" | "danger" | "neutral" {
  const check = watch?.enabled ? watch.lastCheck : null;
  if (check?.status === "changed" && !check.acceptedAt) return "warning";
  if (check?.status === "same") return "success";
  if (check?.status === "failed") return "danger";
  if (check?.status === "skipped") return "warning";
  return "neutral";
}

export function checkInFlight(watch: PromptWatchView | null): boolean {
  return watch?.lastCheck?.status === "queued" || watch?.lastCheck?.status === "running";
}

/** One line on the new model watch, for a status chip. */
export function newModelsLabel(watch: PromptWatchView | null): string {
  const part = watch?.newModels;
  if (!part?.enabled) return "Off";
  if (part.found.length > 0) return `${part.found.length} new ${part.found.length === 1 ? "model" : "models"}`;
  return part.lastScanAt ? "Nothing new" : "Watching";
}

/** Input plus output price, stored per 1K tokens and shown per 1M like the rest of the app. */
export function formatCombinedPrice(per1k: number | null): string {
  return per1k === null ? "no price" : `${formatPer1MPrice(per1k)} per 1M tokens, input + output`;
}

/** Query for the composer: the comparison to copy and the models to select, chosen model first. */
export function compareNewModelQuery(watch: PromptWatchView, inferenceId: string): Record<string, string> {
  return { from: watch.quickCompareId, models: [watch.model.inferenceId, inferenceId].join(",") };
}

/** Model choice watch counts for the Projects page, keyed by project id; empty when drift is off or can't be read. */
export async function fetchPromptWatchSummaries(
  orgId: string,
  projectIds: string[],
): Promise<Record<string, import("./find/project-tab-views").WatchSummary>> {
  if (projectIds.length === 0) return {};
  const params = new URLSearchParams({ projectIds: projectIds.join(",") });
  const res = await fetch(`/api/orgs/${orgId}/prompt-watches/summary?${params}`).catch(() => null);
  if (!res?.ok) return {};
  const data = (await res.json().catch(() => ({}))) as { summaries?: Record<string, import("./find/project-tab-views").WatchSummary> };
  return data.summaries ?? {};
}
