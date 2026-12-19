import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewKeeper, type KeepReply } from "./review-keeper";
import { filterOptions, reviewProblem, splitPassages } from "./synthesis-review";
import type { Sample } from "./types";

const sample = (id: string, patch: Partial<Sample> = {}): Sample => ({
	id, kind: "rag", input: `Question ${id}?`, expected: { type: "equals", value: "Five." },
	environment: {}, metadata: {}, tags: [], answerable: true, questionType: "lookup", ...patch,
});

describe("checking generated questions", () => {
	it("says what stops a save and where to fix it", () => {
		const kept = [sample("a"), sample("b", { input: " " })];
		expect(reviewProblem({ name: " ", nameTaken: false, kept })?.at).toBe("name");
		expect(reviewProblem({ name: "Leave", nameTaken: true, kept })?.at).toBe("name");
		expect(reviewProblem({ name: "Leave", nameTaken: false, kept })).toEqual({ text: "1 question is blank.", at: { id: "b" } });
		expect(reviewProblem({ name: "Leave", nameTaken: false, kept: [] })?.text).toBe("Keep at least one question.");
		expect(reviewProblem({ name: "Leave", nameTaken: false, kept: [sample("a")] })).toBeNull();
	});

	it("offers only the filters that find something, and the one in use", () => {
		const kept = [sample("a"), sample("b", { answerable: false, questionType: "unanswerable" }), sample("c", { expected: { type: "equals", value: "" } })];
		expect(filterOptions(kept, "all").map((option) => option.label)).toEqual(["All questions (3)", "No expected answer (1)", "Can't be answered (1)"]);
		expect(filterOptions(kept, "fix").map((option) => option.label)).toContain("To fix (0)");
	});

	it("puts the passage that holds the answer apart, and none for a question without one", () => {
		const rag = { context: ["A", "B holds it.", { text: "C" }], referenceContexts: ["B holds it. "] };
		expect(splitPassages(sample("a", rag))).toEqual({ answer: ["B holds it."], others: ["A", "C"] });
		expect(splitPassages(sample("a", { ...rag, answerable: false })).answer).toEqual([]);
		expect(splitPassages(sample("a"))).toEqual({ answer: [], others: [] });
	});
});

describe("keeping changes", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	function keeper(replies: Array<KeepReply | Error>) {
		const sent: any[] = [];
		const states: string[] = [];
		const instance = new ReviewKeeper(0, async (body) => {
			sent.push(structuredClone(body));
			const reply = replies.shift() ?? { revision: body.revision + 1, nameTaken: false };
			if (reply instanceof Error) throw reply;
			return reply;
		}, (state) => states.push(state));
		return { instance, sent, states };
	}

	it("sends one request after a pause, with the last of each change", async () => {
		const { instance, sent, states } = keeper([]);
		instance.change({ edits: [{ id: "a", answer: "S" }] });
		instance.change({ edits: [{ id: "a", answer: "Six." }], name: "Leave" });
		instance.change({ edits: [{ id: "a", removed: true }] });
		await vi.runAllTimersAsync();
		expect(sent).toEqual([{ revision: 0, name: "Leave", edits: [{ id: "a", answer: "Six.", removed: true }] }]);
		expect(states.at(-1)).toBe("kept");
		expect(instance.revision).toBe(1);
	});

	it("sends what was typed during a request after it, with the new revision", async () => {
		const { instance, sent } = keeper([]);
		instance.change({ name: "L" });
		const first = instance.flush();
		instance.change({ name: "Leave" });
		expect(await first).toBe(true);
		expect(sent).toEqual([{ revision: 0, name: "L", edits: [] }, { revision: 1, name: "Leave", edits: [] }]);
	});

	it("holds on to a change that couldn't be sent, under anything typed since", async () => {
		const { instance, sent, states } = keeper([new Error("offline")]);
		instance.change({ edits: [{ id: "a", answer: "Six.", question: "Q?" }] });
		expect(await instance.flush()).toBe(false);
		expect(states.at(-1)).toBe("failed");
		instance.change({ edits: [{ id: "a", answer: "Seven." }] });
		expect(await instance.flush()).toBe(true);
		expect(sent.at(-1)).toEqual({ revision: 0, edits: [{ id: "a", answer: "Seven.", question: "Q?" }] });
	});

	it("stops sending once the questions were changed somewhere else", async () => {
		const { instance, sent, states } = keeper([{ conflict: true }]);
		instance.change({ name: "Leave" });
		await vi.runAllTimersAsync();
		instance.change({ name: "Leave 2" });
		await vi.runAllTimersAsync();
		expect(await instance.flush(true)).toBe(false);
		expect(sent).toHaveLength(1);
		expect(states.at(-1)).toBe("conflict");
	});
});
