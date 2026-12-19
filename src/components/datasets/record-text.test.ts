import { describe, expect, it } from "vitest";
import { expectedLabel, expectedText, inputText } from "./record-text";

describe("record text", () => {
	it("shows the question, not its JSON", () => {
		expect(inputText({ prompt: "How many days?" })).toBe("How many days?");
		expect(inputText("Plain")).toBe("Plain");
		expect(inputText(null)).toBe("");
	});

	it("reads chat messages as a conversation", () => {
		const turns = [{ role: "user", content: "Hi" }, { role: "assistant", content: "Hello" }];
		expect(inputText({ messages: turns })).toBe("user: Hi\nassistant: Hello");
		expect(inputText(turns)).toBe("user: Hi\nassistant: Hello");
	});

	it("keeps every field when the input has several or is nested", () => {
		expect(inputText({ question: "Q", locale: "de" })).toBe('{"question":"Q","locale":"de"}');
		expect(inputText({ order: { id: 1 } })).toBe('{"order":{"id":1}}');
	});

	it("leaves out passages and sources in a list, and keeps them in the full view", () => {
		const input = { query: "What is the SLA?", retrieved_contexts: [{ id: "sla" }] };
		expect(inputText(input)).toBe("What is the SLA?");
		expect(inputText(input, true)).toContain("retrieved_contexts");
		const expected = { type: "equals", value: { text: "99.9%", citations: ["sla"] } };
		expect(expectedText(expected)).toBe("99.9%");
		expect(expectedText(expected, true)).toContain("citations");
	});

	it("shows text answers as text and structured ones as JSON", () => {
		expect(expectedText({ type: "equals", value: "20 days" })).toBe("20 days");
		expect(expectedText({ type: "equals", value: { total: 9 } })).toBe('{"total":9}');
		expect(expectedText({ type: "equals", value: { total: 9 } }, true)).toContain("\n");
		expect(expectedText({ type: "contains", value: ["a", "b"] })).toBe("a, b");
		expect(expectedText({ type: "matches", pattern: "^ok" })).toBe("^ok");
		expect(expectedText(undefined)).toBe("");
	});

	it("says how the answer is checked when it isn't plain equality", () => {
		expect(expectedLabel({ type: "equals", value: "x" })).toBe("Expected answer");
		expect(expectedLabel({ type: "contains", value: "x" })).toBe("Expected answer contains");
	});
});
