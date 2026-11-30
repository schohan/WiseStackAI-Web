import { describe, expect, it } from "vitest";
import {
	expectedObject,
	extractionDatasetProblem,
	normalizeFieldSchema,
	suggestFieldSchema,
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
