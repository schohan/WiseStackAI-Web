/** The Watches page's rows: model choices, watched or not, and approved models. */
import type { DriftAlertView } from "../drift-alerts";
import type { PromptWatchView, UnwatchedChoiceView } from "../prompt-watch-api";
import { approvalNeedsLook, isApprovalAlert, watchAttention } from "./project-tab-views";
import type { ProjectBenchmark } from "./types";

export interface ChoiceRow extends UnwatchedChoiceView {
	watch: PromptWatchView | null;
}

export const choiceRowKey = (quickCompareId: string) => `choice-${quickCompareId}`;
export const approvedRowKey = (benchmarkId: string) => `approved-${benchmarkId}`;

/** Every model choice: watched ones newest first, then those nobody watches yet. */
export function choiceRows(watches: readonly PromptWatchView[], unwatched: readonly UnwatchedChoiceView[]): ChoiceRow[] {
	return [
		...watches.map((watch) => ({ quickCompareId: watch.quickCompareId, choiceName: watch.choiceName, model: watch.model, watch })),
		...unwatched.map((choice) => ({ ...choice, watch: null })),
	];
}

/** Keys of the rows that need a look now. */
export function attentionKeys(
	choices: readonly ChoiceRow[],
	approved: readonly ProjectBenchmark[],
	alerts: readonly DriftAlertView[],
): string[] {
	return [
		...choices.filter((row) => row.watch && watchAttention(row.watch).length > 0).map((row) => choiceRowKey(row.quickCompareId)),
		...approved.filter((benchmark) => approvalNeedsLook(benchmark, alerts)).map((benchmark) => approvedRowKey(benchmark._id)),
	];
}

/** The row a linked alert is about, or null when it isn't on this page. */
export function alertRowKey(
	alert: Pick<DriftAlertView, "benchmarkId" | "quickCompareId">,
	choices: readonly ChoiceRow[],
	approved: readonly ProjectBenchmark[],
): string | null {
	if (alert.quickCompareId && choices.some((row) => row.quickCompareId === alert.quickCompareId)) return choiceRowKey(alert.quickCompareId);
	const benchmark = approved.find((entry) => isApprovalAlert(entry, alert));
	return benchmark ? approvedRowKey(benchmark._id) : null;
}
