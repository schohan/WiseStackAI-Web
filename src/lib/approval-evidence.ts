/**
 * What an approval rests on: how much was tested, what the must-haves say, what it costs and what
 * could go wrong. One screen for an approver, and the evidence labels used elsewhere.
 */
import { casesPerModel, casesText, comparisonTests } from "./comparison-dataset-test";
import type { ProjectBenchmark } from "./find/types";
import { checkMustHaves, mustHavesText, requestCost, type MustHaveCheck, type MustHaves } from "./must-haves";
import { SMOKE_ROW_LIMIT } from "./features/golden-datasets/workflows/datasets/dataset-profile";

/** "1 prompt, 3 votes" for a comparison, "200 cases" for a dataset test. */
export function evidenceText(input: { cases: number | null } | { votes: number }): string {
	if ("cases" in input) return casesText(input.cases);
	return `1 prompt, ${input.votes} ${input.votes === 1 ? "vote" : "votes"}`;
}

export interface ApprovalEvidence {
	/** "No dataset test" or "12 cases"; null when the record doesn't say. */
	text: string | null;
	/** No dataset test, or fewer cases than results can lean on. */
	limited: boolean;
}

/** The evidence for a model approved or submitted on this record. `all` holds the project's dataset tests. */
export function approvalEvidence(record: ProjectBenchmark, all: readonly ProjectBenchmark[], modelId: string): ApprovalEvidence {
	const from = (cases: number | null): ApprovalEvidence => ({ text: casesText(cases) || null, limited: cases !== null && cases < SMOKE_ROW_LIMIT });
	if (record.kind !== "decision") {
		const runs = record.runs ?? [];
		const run = runs.find((item) => item.approvedModel?.modelId === modelId || item.recommendation?.modelId === modelId)
			?? runs.find((item) => item.status === "completed" && item.modelSnapshots?.some((model) => model.modelId === modelId));
		return from(casesPerModel(run ?? null, record.defaultConfig?.runsPerSample));
	}
	// Chosen on the comparison, which may have a dataset test of its own.
	const comparisonId = (record.approvedModel?.withoutBenchmark ?? record.recommendation?.withoutBenchmark)?.quickCompareId;
	const test = comparisonId
		? comparisonTests(all, comparisonId).find((item) => item.state === "completed" && item.rows.some((row) => row.modelId === modelId && row.value !== null))
		: undefined;
	return test ? from(test.cases) : { text: "No dataset test", limited: true };
}

export interface ApprovalFacts {
	mustHaves: MustHaves | null;
	latencyMs: number | null;
	/** Average cost of one request. */
	costUsd: number | null;
	monthlyUsd: number | null;
	/** Cases answered in a dataset test; null without one. */
	cases: number | null;
	/** "Accuracy 91.0%" */
	score: string | null;
	/** Votes on one prompt, when it was compared. */
	votes?: { won: number; counted: number };
	passed?: { passed: number; total: number; costUsd: number | null };
	/** The lowest score that passed, in percent. */
	passMark?: number;
	/** A model that did better in the same evidence. */
	better?: { name: string; score: string } | null;
	selfJudged?: boolean;
	/** No provider was called. */
	sample?: boolean;
	/** "38% cheaper, 20% slower" against the model it replaces. */
	switching?: { from: string; text: string } | null;
}

export interface ApprovalSummary {
	mustHaves: { text: string | null; checks: MustHaveCheck[] };
	evidence: { limited: boolean; lines: string[] };
	cost: string[];
	switching: { from: string; text: string } | null;
	/** What to weigh, most serious first. */
	risks: string[];
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function monthlyText(value: number): string {
	return `$${value.toLocaleString("en-US", { minimumFractionDigits: value < 100 ? 2 : 0, maximumFractionDigits: value < 100 ? 2 : 0 })}`;
}

export function approvalSummary(facts: ApprovalFacts): ApprovalSummary {
	const text = mustHavesText(facts.mustHaves);
	const checks = checkMustHaves(facts.mustHaves, facts);
	const limited = facts.cases === null || facts.cases < SMOKE_ROW_LIMIT;
	const failed = facts.passed ? facts.passed.total - facts.passed.passed : 0;
	return {
		mustHaves: { text: text && upper(text), checks },
		evidence: {
			limited,
			lines: [
				facts.cases === null ? "No dataset test" : [evidenceText({ cases: facts.cases }), facts.score].filter(Boolean).join(": "),
				facts.passed ? `${facts.passed.passed.toLocaleString("en-US")} of ${facts.passed.total.toLocaleString("en-US")} answers passed${facts.passMark === undefined ? "" : `, with no score under ${facts.passMark}%`}` : null,
				facts.votes ? (facts.votes.counted > 0 ? `${evidenceText({ votes: facts.votes.counted })}: preferred in ${facts.votes.won}` : "1 prompt, not voted on") : null,
			].filter((line): line is string => line !== null),
		},
		cost: [
			facts.monthlyUsd !== null ? `${monthlyText(facts.monthlyUsd)} a month, projected` : null,
			facts.costUsd !== null ? `${requestCost(facts.costUsd)} a request` : null,
			facts.passed && facts.passed.costUsd !== null ? `${requestCost(facts.passed.costUsd)} per passed case` : null,
		].filter((line): line is string => line !== null),
		switching: facts.switching ?? null,
		risks: [
			facts.sample ? "This was a sample run: no provider was called, so the numbers are made up." : null,
			checks.some((check) => check.state === "over") ? "It doesn't meet every must-have."
				: checks.some((check) => check.state === "unknown") ? "A must-have couldn't be checked." : null,
			facts.cases === null
				? `Limited evidence: it was compared on one prompt, not tested on a dataset.`
				: limited ? `Limited evidence: ${casesText(facts.cases)}. ${SMOKE_ROW_LIMIT} or more give results you can lean on.` : null,
			facts.better ? `${facts.better.name} scored higher: ${facts.better.score}.` : null,
			failed > 0 ? `${failed.toLocaleString("en-US")} ${failed === 1 ? "answer" : "answers"} failed or scored low.` : null,
			facts.selfJudged ? "The model judged its own answers, so its score may be too high." : null,
			facts.monthlyUsd === null ? "No monthly cost: the project has no estimate of its volume." : null,
		].filter((line): line is string => line !== null),
	};
}
