/**
 * Rules for cases a person writes (or drafts) by hand, and the draft-job helper the panels share.
 * Kept free of Svelte so the save rules can be unit tested and every panel says the same thing.
 */
import { taskTypeUsesCriteria, type DatasetTaskType } from "../dataset-task-types";

interface AuthoredCase {
	input: unknown;
	expected: object;
}

/** The expected value of a case, or undefined for assertions that carry none (e.g. a regex match). */
export function expectedValueOf(sample: { expected: object }): unknown {
	return "value" in sample.expected ? sample.expected.value : undefined;
}

/** Checklist task types grade answers against criteria, so an expected answer is optional there. */
export function expectedAnswerRequired(taskType: DatasetTaskType | null | undefined): boolean {
	return !taskTypeUsesCriteria(taskType);
}

function isBlank(value: unknown): boolean {
	if (value == null) return true;
	return typeof value === "string" ? value.trim().length === 0 : false;
}

export function caseInputMissing(sample: AuthoredCase): boolean {
	return isBlank(sample.input);
}

/** A case whose expected answer is required and empty. Cases with no `value` (e.g. rubric-only) pass. */
export function caseExpectedMissing(sample: AuthoredCase, taskType: DatasetTaskType | null | undefined): boolean {
	return expectedAnswerRequired(taskType) && "value" in sample.expected && isBlank(expectedValueOf(sample));
}

function cases(count: number): string {
	return count === 1 ? "1 case needs" : `${count} cases need`;
}

/**
 * Why a hand-written dataset can't be saved yet, in words for the person, or null when it can.
 * Checks in the order the form reads: name, task type, then the cases.
 */
export function authoredDatasetBlocker(input: {
	name: string;
	taskType: DatasetTaskType | null | undefined;
	samples: readonly AuthoredCase[];
	/** A new version of an existing dataset has no name or task type of its own. */
	isNewVersion?: boolean;
}): string | null {
	if (!input.isNewVersion) {
		if (!input.name.trim()) return "Name the dataset.";
		if (!input.taskType) return "Choose what you are testing.";
	}
	if (input.samples.length === 0) return "Add at least one case.";
	const noInput = input.samples.filter(caseInputMissing).length;
	if (noInput > 0) return `${cases(noInput)} an input.`;
	const noExpected = input.samples.filter((sample) => caseExpectedMissing(sample, input.taskType)).length;
	if (noExpected > 0) return `${cases(noExpected)} an expected answer.`;
	return null;
}

interface DraftJob {
	status: string;
	errorMessage?: string;
	draftSamples?: unknown[];
	draftCriteria?: string[];
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
	const data = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) throw new Error(data.error ?? fallback);
	return data;
}

/**
 * Starts a draft-only synthesis job (criteria or cases) and waits for it to be ready.
 * Throws a message fit to show when it fails, is cancelled, times out, or `isStopped()` turns true.
 */
export async function runDraftJob(
	orgId: string,
	body: Record<string, unknown>,
	options: { isStopped?: () => boolean; pollMs?: number; timeoutMs?: number; failure?: string } = {},
): Promise<DraftJob> {
	const { isStopped = () => false, pollMs = 1000, timeoutMs = 120_000, failure = "Drafting failed. Try again." } = options;
	const started = await readJson<{ jobId: string }>(
		await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
		"Could not start drafting",
	);
	const deadline = Date.now() + timeoutMs;
	while (!isStopped()) {
		const job = await readJson<DraftJob>(
			await fetch(`/api/orgs/${orgId}/datasets/synthesis-jobs/${started.jobId}`),
			"Could not check the draft",
		);
		if (job.status === "ready_for_review") return job;
		if (job.status === "failed" || job.status === "cancelled") throw new Error(job.errorMessage ?? failure);
		if (Date.now() > deadline) throw new Error("Drafting is taking too long. Try again.");
		await new Promise((resolve) => setTimeout(resolve, pollMs));
	}
	throw new Error("Drafting stopped.");
}
