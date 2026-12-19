/** Cases built from one prompt: how each is stored, and what stops the save. Pure. */
import { caseExpectedMissing, caseInputMissing, expectedAnswerRequired } from "../../../lib/datasets/case-authoring";
import { DATASET_TASK_TYPES, type DatasetTaskType } from "../../../lib/dataset-task-types";
import { estimateSynthesisCredits } from "../../../lib/features/billing/workflows/accounts/credit-costs";
import { expectedText, inputText } from "../record-text";
import type { PromptCaseSource, Sample } from "./types";

export const DRAFT_COUNT = 3;
export const MAX_CASES = 50;

/** Drafting is charged per case, when the cases are ready. */
export function draftCost(count: number): number {
	return estimateSynthesisCredits({ contextCount: count, documentCount: 0, maxGoldensPerContext: 1 });
}

/** Task types whose cases are text in, text out. The rest need passages, fields, documents to rank, or tools and turns. */
export const TASK_CHOICES = DATASET_TASK_TYPES.filter((task) => !["document_qa", "field_extraction", "retrieval", "chat_agent"].includes(task.id));

export type CaseOrigin = "prompt" | "draft" | "manual";

export function textCase(input: string, expected = "", origin: CaseOrigin = "manual", source?: PromptCaseSource): Sample {
	return {
		id: crypto.randomUUID(),
		kind: "text_generation",
		input,
		expected: { type: "equals", value: expected },
		environment: {},
		metadata:
			origin === "draft"
				? { source: "drafted" }
				: origin === "prompt"
					? { source: "quick_compare", ...(source?.matchId ? { quickCompareId: source.matchId } : {}) }
					: {},
		tags: [],
		...(origin === "prompt" && source?.files?.length ? { files: source.files } : {}),
	};
}

/** The cases as the dataset keeps them. A blank answer is stored as "nothing to compare", not as an empty answer. */
export function casesToSave(samples: readonly Sample[], context: string): Sample[] {
	return samples.map((sample) => {
		const answer = expectedText(sample.expected).trim();
		return {
			...sample,
			input: inputText(sample.input, true).trim(),
			expected: answer ? { type: "equals", value: answer } : { type: "contains", value: [] },
			...(context.trim() ? { context: context.trim() } : {}),
		};
	});
}

/** `base`, or `base 2`, `base 3`… when datasets already have it. */
export function freeName(base: string, taken: readonly string[]): string {
	const names = new Set(taken);
	let name = base;
	for (let next = 2; names.has(name); next++) name = `${base} ${next}`;
	return name;
}

export type CaseProblemPlace = "name" | "criteria" | { id: string; field: "input" | "expected" };

/** What stops the save, and where to fix it. Read in the order the form shows. */
export function promptCasesProblem(input: {
	name: string;
	nameTaken: boolean;
	taskType: DatasetTaskType;
	criteria: readonly string[];
	samples: readonly Sample[];
}): { text: string; at: CaseProblemPlace | null } | null {
	const { taskType, samples } = input;
	if (!input.name.trim()) return { text: "Name the dataset.", at: "name" };
	if (input.nameTaken) return { text: "Choose a name no other dataset has.", at: "name" };
	const noAnswer = samples.filter((sample) => caseExpectedMissing(sample, null));
	if (samples.length > 0 && !expectedAnswerRequired(taskType) && noAnswer.length > 0 && input.criteria.every((item) => !item.trim())) {
		return { text: "Add what a good answer does, or an expected answer on every case.", at: "criteria" };
	}
	if (samples.length === 0) return { text: "Add at least one case.", at: null };
	const noInput = samples.filter(caseInputMissing);
	if (noInput.length > 0) {
		return { text: noInput.length === 1 ? "1 case needs an input." : `${noInput.length} cases need an input.`, at: { id: noInput[0]!.id, field: "input" } };
	}
	if (expectedAnswerRequired(taskType) && noAnswer.length > 0) {
		return {
			text: noAnswer.length === 1 ? "1 case needs an expected answer." : `${noAnswer.length} cases need an expected answer.`,
			at: { id: noAnswer[0]!.id, field: "expected" },
		};
	}
	return null;
}
