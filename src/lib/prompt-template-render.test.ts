import { describe, expect, it } from "vitest";
import {
	caseSlotValues,
	missingTemplateSlots,
	renderPromptTemplate,
	templateSlots,
} from "./prompt-template-render";

describe("templateSlots", () => {
	it("lists each slot once, in order, ignoring spacing", () => {
		expect(templateSlots("A {{question}} B {{ context }} C {{question}}")).toEqual(["question", "context"]);
		expect(templateSlots("No slots here.")).toEqual([]);
	});
});

describe("renderPromptTemplate", () => {
	it("fills known slots and leaves unknown ones as written", () => {
		expect(renderPromptTemplate("Q: {{question}} / {{unknown}}", { question: "Why?" })).toBe(
			"Q: Why? / {{unknown}}",
		);
	});
});

describe("caseSlotValues", () => {
	it("maps plain-text input onto input and question aliases", () => {
		const values = caseSlotValues({ input: "What is the refund window?", context: ["Chunk A", "Chunk B"] });
		expect(values.input).toBe("What is the refund window?");
		expect(values.question).toBe("What is the refund window?");
		expect(values.query).toBe("What is the refund window?");
		expect(values.context).toBe("[1] Chunk A\n\n[2] Chunk B");
	});

	it("exposes object input keys and Ragas retrieved contexts, never answers", () => {
		const values = caseSlotValues({
			input: {
				user_input: "Total?",
				receipt_text: "TOTAL 12.50",
				retrieved_contexts: [{ content: "page 1" }, "page 2"],
				expected: "12.50",
			},
		});
		expect(values.question).toBe("Total?");
		expect(values.receipt_text).toBe("TOTAL 12.50");
		expect(values.context).toBe("[1] page 1\n\n[2] page 2");
		expect(values.expected).toBeUndefined();
	});
});

describe("missingTemplateSlots", () => {
	it("reports slots some cases cannot fill", () => {
		const samples = [{ input: { question: "a", receipt_text: "x" } }, { input: { question: "b" } }];
		expect(missingTemplateSlots("{{question}} {{receipt_text}}", samples)).toEqual([
			{ slot: "receipt_text", cases: 1 },
		]);
		expect(missingTemplateSlots("No slots", samples)).toEqual([]);
	});
});
