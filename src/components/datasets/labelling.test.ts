import { describe, expect, it } from "vitest";
import { expectedFromEdits, fieldEdits, listColumns, nextToReview } from "./labelling";
import type { DatasetField } from "../../lib/dataset-task-types";

const schema: DatasetField[] = [
	{ name: "merchant", type: "text" },
	{ name: "total", type: "money" },
	{ name: "items", type: "list" },
	{ name: "count", type: "number" },
	{ name: "tags", type: "list" },
];

describe("labelling", () => {
	it("shows each field as text, line items as one row per line", () => {
		const edits = fieldEdits(
			{ merchant: "Blue Bottle", total: "$12.50", items: [{ name: "Latte", price: "5.50" }, { name: "Croissant", price: "7.00" }], count: 2 },
			schema,
		);
		expect(edits.map((edit) => edit.text)).toEqual(["Blue Bottle", "$12.50", "Latte | 5.50\nCroissant | 7.00", "2", ""]);
		expect(edits[2].columns).toEqual(["name", "price"]);
		expect(edits[4].columns).toEqual([]);
	});

	it("round-trips edits back to the expected object", () => {
		const edits = fieldEdits({ merchant: "Blue Bottle", items: [{ name: "Latte", price: "5.50" }], count: 2, tags: ["a", "b"] }, schema);
		edits[0].text = "Blue Bottle Coffee";
		edits[2].text = "Latte | 5.75\n\nCroissant|7.00";
		edits[3].text = "3";
		expect(expectedFromEdits(edits)).toEqual({
			merchant: "Blue Bottle Coffee",
			items: [
				{ name: "Latte", price: "5.75" },
				{ name: "Croissant", price: "7.00" },
			],
			count: 3,
			tags: ["a", "b"],
		});
	});

	it("leaves blank fields out and keeps a non-numeric number as typed", () => {
		const edits = fieldEdits({}, schema);
		edits[3].text = "about 4";
		expect(expectedFromEdits(edits)).toEqual({ count: "about 4" });
	});

	it("gives an empty list the columns other cases use", () => {
		const cases = [{ expected: { type: "equals", value: { items: [] } } }, { expected: { type: "equals", value: { items: [{ name: "Tea", price: "2" }] } } }];
		const known = listColumns(cases, schema);
		expect(known).toEqual({ items: ["name", "price"] });
		const edits = fieldEdits({ items: [] }, schema, known);
		edits[2].text = "Cake | 3.00";
		expect(expectedFromEdits(edits)).toEqual({ items: [{ name: "Cake", price: "3.00" }] });
	});

	it("finds the next case to review, wrapping round", () => {
		const cases = [{ reviewed: false }, {}, { reviewed: false }, {}];
		expect(nextToReview(cases, 0)).toBe(2);
		expect(nextToReview(cases, 2)).toBe(0);
		expect(nextToReview([{}, {}], 0)).toBeNull();
	});
});
