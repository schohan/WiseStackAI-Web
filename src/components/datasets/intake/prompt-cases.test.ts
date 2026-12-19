import { describe, expect, it } from "vitest";
import { TASK_CHOICES, casesToSave, draftCost, freeName, promptCasesProblem, textCase } from "./prompt-cases";

const source = {
	prompt: "Read this receipt.",
	matchId: "m1",
	files: [{ fileId: "f1", name: "receipt.png", mimeType: "image/png" }],
};

describe("cases from a prompt", () => {
	it("keeps the comparison and its files on the prompt's case only", () => {
		const first = textCase(source.prompt, "", "prompt", source);
		expect(first.files).toEqual(source.files);
		expect(first.metadata).toEqual({ source: "quick_compare", quickCompareId: "m1" });
		const drafted = textCase("Another", "Yes", "draft", source);
		expect(drafted.files).toBeUndefined();
		expect(drafted.metadata).toEqual({ source: "drafted" });
	});

	it("stores a blank answer as nothing to compare, and the shared context only when there is one", () => {
		const cases = [textCase(" Ask ", " Yes "), textCase("Ask too", "  ")];
		expect(casesToSave(cases, " We are Acme. ")).toMatchObject([
			{ input: "Ask", expected: { type: "equals", value: "Yes" }, context: "We are Acme." },
			{ input: "Ask too", expected: { type: "contains", value: [] } },
		]);
		expect(casesToSave(cases, " ")[0]).not.toHaveProperty("context");
	});

	it("suggests a name no dataset has", () => {
		expect(freeName("Refunds", [])).toBe("Refunds");
		expect(freeName("Refunds", ["Refunds", "Refunds 2"])).toBe("Refunds 3");
	});

	it("offers only task types plain text cases can test", () => {
		expect(TASK_CHOICES.map((task) => task.id)).toEqual(["question_answering", "classification", "summarization", "research", "custom"]);
		expect(draftCost(3)).toBe(6);
	});
});

describe("promptCasesProblem", () => {
	const answered = textCase("Ask", "Yes");
	const blank = textCase("", "Yes");
	const open = textCase("Ask", "");
	const base = { name: "Refunds", nameTaken: false, taskType: "question_answering" as const, criteria: [], samples: [answered] };

	it("points at the first thing to fix", () => {
		expect(promptCasesProblem(base)).toBeNull();
		expect(promptCasesProblem({ ...base, name: " " })?.at).toBe("name");
		expect(promptCasesProblem({ ...base, nameTaken: true })?.at).toBe("name");
		expect(promptCasesProblem({ ...base, samples: [] })).toEqual({ text: "Add at least one case.", at: null });
		expect(promptCasesProblem({ ...base, samples: [answered, blank] })).toEqual({ text: "1 case needs an input.", at: { id: blank.id, field: "input" } });
		expect(promptCasesProblem({ ...base, samples: [answered, open] })?.at).toEqual({ id: open.id, field: "expected" });
	});

	it("asks judged types for criteria unless every case has an answer", () => {
		const judged = { ...base, taskType: "research" as const };
		expect(promptCasesProblem({ ...judged, samples: [answered, open], criteria: [" "] })?.at).toBe("criteria");
		expect(promptCasesProblem({ ...judged, samples: [answered, open], criteria: ["Cites a source"] })).toBeNull();
		expect(promptCasesProblem({ ...judged, samples: [answered] })).toBeNull();
	});
});
