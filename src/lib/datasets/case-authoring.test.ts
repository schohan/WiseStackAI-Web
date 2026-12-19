import { afterEach, describe, expect, it, vi } from "vitest";
import {
	DraftWaitError,
	authoredDatasetBlocker,
	caseExpectedMissing,
	expectedAnswerRequired,
	expectedValueOf,
	runDraftJob,
} from "./case-authoring";

const filled = { input: "What is 2+2?", expected: { type: "equals", value: "4" } };
const noExpected = { input: "What is 3+3?", expected: { type: "equals", value: "  " } };
const noInput = { input: "", expected: { type: "equals", value: "x" } };

describe("authoredDatasetBlocker", () => {
	const base = { name: "Maths", taskType: "question_answering" as const };

	it("asks for the name, then the task type, then cases, in that order", () => {
		expect(authoredDatasetBlocker({ ...base, name: " ", taskType: null, samples: [] })).toBe("Name the dataset.");
		expect(authoredDatasetBlocker({ ...base, taskType: null, samples: [] })).toBe("Choose what you are testing.");
		expect(authoredDatasetBlocker({ ...base, samples: [] })).toBe("Add at least one case.");
	});

	it("counts cases missing an input or an expected answer", () => {
		expect(authoredDatasetBlocker({ ...base, samples: [filled, noInput] })).toBe("1 case needs an input.");
		expect(authoredDatasetBlocker({ ...base, samples: [noExpected, noExpected, filled] })).toBe("2 cases need an expected answer.");
		expect(authoredDatasetBlocker({ ...base, samples: [filled] })).toBeNull();
	});

	it("lets checklist-graded task types save without expected answers", () => {
		expect(expectedAnswerRequired("research")).toBe(false);
		expect(authoredDatasetBlocker({ ...base, taskType: "research", samples: [noExpected] })).toBeNull();
	});

	it("skips name and task type for a new version", () => {
		expect(authoredDatasetBlocker({ name: "", taskType: null, samples: [filled], isNewVersion: true })).toBeNull();
	});

	it("passes assertions that carry no value", () => {
		const regex = { input: "Say hi", expected: { type: "matches", pattern: "^hi" } };
		expect(expectedValueOf(regex)).toBeUndefined();
		expect(caseExpectedMissing(regex, "question_answering")).toBe(false);
	});
});

describe("runDraftJob", () => {
	afterEach(() => vi.unstubAllGlobals());

	function stubFetch(statuses: Array<Record<string, unknown>>) {
		const calls: string[] = [];
		const queue = [...statuses];
		vi.stubGlobal("fetch", vi.fn(async (url: string) => {
			calls.push(url);
			const body = url.endsWith("/synthesis-jobs") ? { jobId: "j1" } : queue.shift();
			return new Response(JSON.stringify(body), { status: 200 });
		}));
		return calls;
	}

	it("polls until the draft is ready and returns it", async () => {
		const calls = stubFetch([{ status: "generating" }, { status: "ready_for_review", draftSamples: [{ input: "a" }] }]);
		const job = await runDraftJob("org", { mode: "draft_cases" }, { pollMs: 0 });
		expect(job.draftSamples).toEqual([{ input: "a" }]);
		expect(calls).toEqual([
			"/api/orgs/org/datasets/synthesis-jobs",
			"/api/orgs/org/datasets/synthesis-jobs/j1",
			"/api/orgs/org/datasets/synthesis-jobs/j1",
		]);
	});

	it("throws the job's error, or the fallback when it has none", async () => {
		stubFetch([{ status: "failed", errorMessage: "No model" }]);
		await expect(runDraftJob("org", {}, { pollMs: 0 })).rejects.toThrow("No model");
		stubFetch([{ status: "cancelled" }]);
		await expect(runDraftJob("org", {}, { pollMs: 0, failure: "Could not draft cases." })).rejects.toThrow("Could not draft cases.");
	});

	it("throws the server's message when the job can't start", async () => {
		vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "A prompt is needed to draft cases" }), { status: 400 })));
		await expect(runDraftJob("org", {})).rejects.toThrow("A prompt is needed to draft cases");
	});

	it("keeps waiting when a status check fails", async () => {
		let checks = 0;
		vi.stubGlobal("fetch", vi.fn(async (url: string) => {
			if (url.endsWith("/synthesis-jobs")) return new Response(JSON.stringify({ jobId: "j1" }));
			checks++;
			if (checks === 1) return new Response("{}", { status: 500 });
			if (checks === 2) throw new TypeError("Failed to fetch");
			return new Response(JSON.stringify({ status: "ready_for_review", draftSamples: [1] }));
		}));
		expect((await runDraftJob("org", {}, { pollMs: 0 })).draftSamples).toEqual([1]);
	});

	it("hands back the job when it takes too long, and picks it up without starting another", async () => {
		const calls = stubFetch([{ status: "generating" }, { status: "ready_for_review" }]);
		const error = await runDraftJob("org", {}, { pollMs: 0, timeoutMs: -1 }).catch((err: unknown) => err);
		expect(error).toBeInstanceOf(DraftWaitError);
		expect((error as DraftWaitError).jobId).toBe("j1");
		calls.length = 0;
		await runDraftJob("org", {}, { pollMs: 0, jobId: "j1" });
		expect(calls).toEqual(["/api/orgs/org/datasets/synthesis-jobs/j1"]);
	});

	it("cancels the job when stopped", async () => {
		const requests: string[] = [];
		vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
			requests.push(`${init?.method ?? "GET"} ${url.split("/").pop()}`);
			return new Response(JSON.stringify({ jobId: "j1" }));
		}));
		await expect(runDraftJob("org", {}, { isStopped: () => true })).rejects.toThrow("stopped");
		expect(requests).toEqual(["POST synthesis-jobs", "DELETE j1"]);
	});
});
