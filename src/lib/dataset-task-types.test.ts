import { describe, expect, it } from "vitest";
import {
	criteriaDatasetProblem,
	criteriaList,
	expectedObject,
	extractionDatasetProblem,
	normalizeCriteria,
	normalizeFieldSchema,
	readTaskFields,
	suggestFieldSchema,
	taskTypeUsesCriteria,
} from "./dataset-task-types";

const receipt = (value: unknown) => ({ expected: { type: "equals", value } });

describe("normalizeFieldSchema", () => {
	it("accepts named, typed fields and trims names", () => {
		expect(normalizeFieldSchema([{ name: " total ", type: "money" }, { name: "date", type: "date" }])).toEqual({
			fields: [
				{ name: "total", type: "money" },
				{ name: "date", type: "date" },
			],
		});
	});

	it("rejects duplicates, bad names and unknown types", () => {
		expect(normalizeFieldSchema([{ name: "a", type: "text" }, { name: "A", type: "text" }])).toHaveProperty("error");
		expect(normalizeFieldSchema([{ name: "1bad", type: "text" }])).toHaveProperty("error");
		expect(normalizeFieldSchema([{ name: "a", type: "colour" }])).toHaveProperty("error");
		expect(normalizeFieldSchema("nope")).toHaveProperty("error");
	});
});

describe("expectedObject", () => {
	it("reads an object or JSON string, nothing else", () => {
		expect(expectedObject(receipt({ total: 1 }))).toEqual({ total: 1 });
		expect(expectedObject(receipt('{"total": 1}'))).toEqual({ total: 1 });
		expect(expectedObject(receipt("12.50"))).toBeNull();
		expect(expectedObject({})).toBeNull();
	});
});

describe("suggestFieldSchema", () => {
	it("guesses list, date, money, number and text from the cases", () => {
		const fields = suggestFieldSchema([
			receipt({ merchant: "Blue Bottle", date: "2026-03-04", total: "$12.50", items: [{ name: "Latte" }], qty: 2 }),
			receipt({ merchant: "Peet's", date: "04/03/2026", total: "9.99", items: [], qty: 1 }),
		]);
		expect(fields).toEqual([
			{ name: "merchant", type: "text" },
			{ name: "date", type: "date" },
			{ name: "total", type: "money" },
			{ name: "items", type: "list" },
			{ name: "qty", type: "number" },
		]);
	});
});

describe("extractionDatasetProblem", () => {
	it("needs fields and JSON-object cases", () => {
		const fields = [{ name: "total", type: "money" as const }];
		expect(extractionDatasetProblem(undefined, [receipt({ total: 1 })])).toMatch(/no fields/);
		expect(extractionDatasetProblem(fields, [receipt({ total: 1 }), receipt("1")])).toMatch(/1 of 2 cases/);
		expect(extractionDatasetProblem(fields, [receipt({ total: 1 })])).toBeNull();
	});
});

describe("criteria", () => {
	it("reads one criterion per line or list item, dropping markers, blanks and repeats", () => {
		expect(criteriaList("- Cites sources\n* Covers risks\n\n1. Under 500 words\n- cites sources")).toEqual([
			"Cites sources",
			"Covers risks",
			"Under 500 words",
		]);
		expect(criteriaList([" Names the winner ", 3, ""])).toEqual(["Names the winner"]);
		expect(criteriaList(undefined)).toEqual([]);
	});

	it("validates dataset criteria from a request", () => {
		expect(normalizeCriteria(["Cites sources", " "])).toEqual({ criteria: ["Cites sources"] });
		expect(normalizeCriteria("Cites sources")).toEqual({ error: "criteria must be a list of strings." });
		expect(normalizeCriteria(Array.from({ length: 26 }, (_, i) => `Criterion ${i}`))).toHaveProperty("error");
		expect(normalizeCriteria(["x".repeat(301)])).toHaveProperty("error");
	});

	it("blocks a criteria run only when some case would have nothing to be judged against", () => {
		const cases = [{ rubric: "Cites sources" }, {}];
		expect(criteriaDatasetProblem(["Answers the question"], cases)).toBeNull();
		expect(criteriaDatasetProblem([], [{ rubric: "Cites sources" }])).toBeNull();
		expect(criteriaDatasetProblem(undefined, cases)).toMatch(/1 of 2 cases have no criteria/);
		expect(criteriaDatasetProblem(undefined, [{}, {}])).toMatch(/no criteria for a good answer/);
	});

	it("marks research and custom datasets as judged on criteria", () => {
		expect(taskTypeUsesCriteria("research")).toBe(true);
		expect(taskTypeUsesCriteria("custom")).toBe(true);
		expect(taskTypeUsesCriteria("question_answering")).toBe(false);
		expect(taskTypeUsesCriteria(null)).toBe(false);
	});

	it("reads criteria and the images flag from a request body", () => {
		expect(readTaskFields({ taskType: "research", criteria: ["- Cites sources"], hasImages: true })).toEqual({
			value: { taskType: "research", criteria: ["Cites sources"], hasImages: true },
		});
		expect(readTaskFields({ hasImages: "yes" })).toEqual({ error: "hasImages must be true or false." });
		expect(readTaskFields({ taskType: "image_qa" })).toHaveProperty("error");
	});
});
