import { refreshCreditBalance } from "./features/billing/workflows/accounts/credit-balance-events";
import type { QuickCompareRecord } from "./quick-compare-api";
import type { QuickCompareStatus } from "./features/quick-compare/workflows/quick-compare/quick-compare.schema";

/** Used until the server says otherwise (JOB_STATUS_POLL_MS, sent as `pollIntervalMs`). */
export const DEFAULT_QUICK_COMPARE_POLL_MS = 30_000;

type TrialUpdate = QuickCompareRecord & { status: QuickCompareStatus };

/**
 * A completed match is still in progress until the worker has
 * persisted outputs. Stopping on the status alone leaves the page on an
 * empty comparison until the next full load.
 */
export function quickComparePollSettled(trial: {
  status: QuickCompareStatus;
  outputs?: unknown;
}): boolean {
  if (trial.status === "failed" || trial.status === "cancelled") return true;
  if (trial.status !== "completed") return false;
  return Array.isArray(trial.outputs) && trial.outputs.length > 0;
}

/**
 * Follows a running match until it settles. Updates are pushed over server-sent events as the
 * worker records them; a slow poll of the match (every `pollIntervalMs` from the
 * server, 30 s by default) is the fallback when a push is missed or events are blocked.
 * Returns the stop function.
 */
export function watchQuickCompare(
  orgId: string,
  trialId: string,
  onUpdate: (trial: TrialUpdate) => void,
): () => void {
  const url = `/api/orgs/${orgId}/quick-compare/${trialId}`;
  let stopped = false;
  let pollMs = DEFAULT_QUICK_COMPARE_POLL_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let source: EventSource | undefined;

  function stop() {
    stopped = true;
    if (timer) clearTimeout(timer);
    source?.close();
  }

  function apply(trial: TrialUpdate) {
    if (stopped) return;
    onUpdate(trial);
    if (!quickComparePollSettled(trial)) return;
    stop();
    // A match that failed gives its credits back.
    void refreshCreditBalance();
  }

  async function poll() {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as { trial: TrialUpdate; pollIntervalMs?: number };
        if (stopped) return;
        if (typeof data.pollIntervalMs === "number" && data.pollIntervalMs > 0) {
          pollMs = data.pollIntervalMs;
        }
        apply(data.trial);
      }
    } catch {
      // The next poll or a pushed update brings it.
    }
    if (!stopped) timer = setTimeout(() => void poll(), pollMs);
  }

  if (typeof EventSource !== "undefined") {
    source = new EventSource(`${url}/events`);
    source.addEventListener("trial", (event) => {
      try {
        apply(JSON.parse((event as MessageEvent<string>).data) as TrialUpdate);
      } catch {
        // A malformed event is skipped; the poll still runs.
      }
    });
  }
  void poll();
  return stop;
}
