import { isCurrentApproval, scenarioKey } from "./approval-scope";
import type { ProjectBenchmark } from "./types";

/** The record whose model is approved for this scenario now; a scenario has one at a time. */
export function currentApprovalFor(records: readonly ProjectBenchmark[], scenarioId: string | null | undefined): ProjectBenchmark | null {
	const key = scenarioKey(scenarioId);
	return records.find((record) => isCurrentApproval(record.approvedModel) && scenarioKey(record.scenarioId) === key) ?? null;
}

export interface ModelFacts {
	name: string;
	/** Average cost of one request. */
	costUsd: number | null;
	latencyMs: number | null;
	/** Dataset score, 0 to 1 with higher better; null when it wasn't tested or is on another scale. */
	score: number | null;
}

/** Closer than this reads as the same: one run's cost and speed vary by about as much. */
const SAME = 0.05;

function difference(value: number, base: number, words: { less: string; more: string; times: string; same: string }): string {
	const ratio = value / base;
	if (Math.abs(ratio - 1) < SAME) return words.same;
	if (ratio < 1) return `${Math.round((1 - ratio) * 100)}% ${words.less}`;
	return ratio < 2 ? `${Math.round((ratio - 1) * 100)}% ${words.more}` : `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}× ${words.times}`;
}

/** Whether switching is worth it: "4.2 points higher on the dataset, 38% cheaper, 20% faster". Null when nothing can be compared. */
export function switchingText(model: ModelFacts, current: ModelFacts): string | null {
	const parts: string[] = [];
	if (model.score !== null && current.score !== null) {
		const points = Math.round((model.score - current.score) * 1000) / 10;
		parts.push(points === 0 ? "same dataset score" : `${Math.abs(points).toFixed(1)} points ${points > 0 ? "higher" : "lower"} on the dataset`);
	}
	if (model.costUsd !== null && current.costUsd !== null && current.costUsd > 0) {
		parts.push(difference(model.costUsd, current.costUsd, { less: "cheaper", more: "more expensive", times: "the cost", same: "about the same cost" }));
	}
	if (model.latencyMs !== null && current.latencyMs !== null && current.latencyMs > 0) {
		parts.push(difference(model.latencyMs, current.latencyMs, { less: "faster", more: "slower", times: "the wait", same: "about as fast" }));
	}
	return parts.length > 0 ? parts.join(", ") : null;
}
