/** What the review of generated questions shows and checks. Pure. */
import type { Sample } from "./types";
import { expectedText, inputText } from "../record-text";

/** What the job's `review` part says about the step. */
export interface ReviewState {
	revision: number;
	removedIds: string[];
	description: string;
	nameTaken: boolean;
	documentCount: number;
	requestedCount: number;
}

export type ReviewFilter = "all" | "fix" | "no_answer" | "unanswerable" | "multi_hop";

export const isBlankQuestion = (sample: Sample) => inputText(sample.input, true).trim() === "";
export const hasNoAnswer = (sample: Sample) => expectedText(sample.expected, true).trim() === "";

const MATCHES: Record<ReviewFilter, (sample: Sample) => boolean> = {
	all: () => true,
	fix: isBlankQuestion,
	no_answer: hasNoAnswer,
	unanswerable: (sample) => sample.answerable === false,
	multi_hop: (sample) => sample.answerable !== false && sample.questionType === "multi_hop",
};

const LABELS: Record<ReviewFilter, string> = {
	all: "All questions",
	fix: "To fix",
	no_answer: "No expected answer",
	unanswerable: "Can't be answered",
	multi_hop: "Need two passages",
};

export function matchesFilter(sample: Sample, filter: ReviewFilter): boolean {
	return MATCHES[filter](sample);
}

/** The filters worth offering: the ones that find something, and the one in use. */
export function filterOptions(kept: Sample[], current: ReviewFilter): Array<{ id: ReviewFilter; label: string }> {
	return (Object.keys(LABELS) as ReviewFilter[]).flatMap((id) => {
		const count = kept.filter(MATCHES[id]).length;
		return id === "all" || id === current || count > 0 ? [{ id, label: `${LABELS[id]} (${count})` }] : [];
	});
}

/** What stops the save, and where to fix it: the name, or a question. */
export function reviewProblem(input: { name: string; nameTaken: boolean; kept: Sample[] }): { text: string; at: "name" | { id: string } | null } | null {
	if (!input.name.trim()) return { text: "Name the dataset.", at: "name" };
	if (input.nameTaken) return { text: "Choose a name no other dataset has.", at: "name" };
	if (input.kept.length === 0) return { text: "Keep at least one question.", at: null };
	const blank = input.kept.filter(isBlankQuestion);
	if (blank.length === 0) return null;
	return { text: blank.length === 1 ? "1 question is blank." : `${blank.length} questions are blank.`, at: { id: blank[0]!.id } };
}

/** A question's passages as text, the ones that hold its answer apart from the rest. */
export function splitPassages(sample: Sample): { answer: string[]; others: string[] } {
	const items = sample.context === undefined ? [] : Array.isArray(sample.context) ? sample.context : [sample.context];
	const passages = items.map((item) => {
		if (typeof item === "string") return item;
		const text = item && typeof item === "object" && !Array.isArray(item) ? (item.text ?? item.content) : undefined;
		return typeof text === "string" ? text : JSON.stringify(item, null, 2);
	});
	const gold = new Set(sample.answerable === false ? [] : (sample.referenceContexts ?? []).map((text) => text.trim()));
	return {
		answer: passages.filter((text) => gold.has(text.trim())),
		others: passages.filter((text) => !gold.has(text.trim())),
	};
}
