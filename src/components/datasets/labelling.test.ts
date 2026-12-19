import { describe, expect, it } from "vitest";
import { emptyRow, expectedFromEdits, fieldEdits, fieldProblem, isEdited, listColumns, nextToReview, rebaseEdits } from "./labelling";
import type { DatasetField } from "../../lib/dataset-task-types";

const schema: DatasetField[] = [
	{ name: "merchant", type: "text" },
	{ name: "total", type: "money" },
	{ name: "items", type: "list" },
	{ name: "count", type: "number" },
	{ name: "tags", type: "list" },
	{ name: "date", type: "date" },
];

const stored = {
	merchant: "Blue Bottle",
	total: 12.5,
	items: [{ name: "Tea | large", price: 4, sku: null }, { name: "Cake", price: 8.5 }],
	count: "007",
	tags: ["a\nb", 2],
	paid: true,
	tax: 1.1,
};

function edited(change: (byName: Record<string, ReturnType<typeof fieldEdits>[number]>) => void, answer: Record<string, unknown> = stored) {
	const edits = fieldEdits(answer, schema);
	change(Object.fromEntries(edits.map((edit) => [edit.name, edit])));
	return expectedFromEdits(answer, edits);
}

describe("labelling", () => {
	it("keeps every value, type and extra key when nothing is edited", () => {
		const edits = fieldEdits(stored, schema);
		expect(edits.some(isEdited)).toBe(false);
		expect(expectedFromEdits(stored, edits)).toStrictEqual(stored);
	});

	it("changes only the edited field, keeping the kind of value it had", () => {
		expect(edited((field) => (field.total.text = "13"))).toStrictEqual({ ...stored, total: 13 });
		expect(edited((field) => (field.total.text = "$13.00"))).toStrictEqual({ ...stored, total: "$13.00" });
		expect(edited((field) => (field.count.text = "3"))).toStrictEqual({ ...stored, count: 3 });
	});

	it("changes one cell of one line item and leaves the rest of the list", () => {
		expect(edited((field) => (field.items.rows[1].cells[1] = "9")).items).toStrictEqual([stored.items[0], { name: "Cake", price: 9 }]);
		expect(edited((field) => field.items.rows.splice(0, 1)).items).toStrictEqual([stored.items[1]]);
		const added = edited((field) => field.items.rows.push({ ...emptyRow(field.items.columns), cells: ["Pie", "3", ""] }, emptyRow(field.items.columns)));
		expect(added.items).toStrictEqual([...stored.items, { name: "Pie", price: 3, sku: "" }]);
	});

	it("edits plain lists one item per row", () => {
		expect(edited((field) => (field.tags.rows[1].cells[0] = "3")).tags).toStrictEqual(["a\nb", 3]);
	});

	it("saves a cleared field as one that should be blank, or leaves it unscored when asked", () => {
		expect(edited((field) => (field.total.text = " "))).toStrictEqual({ ...stored, total: null });
		expect(edited((field) => (field.tags.rows = []))).toStrictEqual({ ...stored, tags: [] });
		const unscored = edited((field) => ((field.total.text = ""), (field.total.blank = "unscored")));
		expect("total" in unscored).toBe(false);
	});

	it("leaves a missing field unscored until the person says it should be blank", () => {
		expect(fieldEdits({}, schema)[0].blank).toBe("unscored");
		expect(fieldEdits({ merchant: null }, schema)[0].blank).toBe("expected");
		expect(edited((field) => (field.merchant.blank = "expected"), {})).toStrictEqual({ merchant: null });
	});

	it("edits the key that is stored, whatever its capitals", () => {
		expect(edited((field) => (field.total.text = "2"), { Total: 1 })).toStrictEqual({ Total: 2 });
	});

	it("gives an empty list the columns other records use", () => {
		const known = listColumns([{ items: [] }, null, { items: [{ name: "Tea", price: "2" }] }], schema);
		expect(known).toEqual({ items: ["name", "price"] });
		expect(fieldEdits({ items: [] }, schema, known)[2].columns).toEqual(["name", "price"]);
	});

	it("puts the person's edits on top of a newer answer", () => {
		const mine = fieldEdits(stored, schema);
		mine[0].text = "Blue Bottle Coffee";
		const newer = { ...stored, merchant: "BB", total: 20 };
		const rebased = rebaseEdits(mine, fieldEdits(newer, schema));
		expect(expectedFromEdits(newer, rebased)).toStrictEqual({ ...newer, merchant: "Blue Bottle Coffee" });
	});

	it("names values the scorer can't read as their type", () => {
		const problem = (name: string, text: string) => fieldProblem({ ...fieldEdits({}, schema).find((edit) => edit.name === name)!, text });
		expect(problem("date", "31/31/2026")).toMatch(/date/);
		expect(problem("date", "31 March 2026")).toBeNull();
		expect(problem("total", "not a price")).toMatch(/amount/);
		expect(problem("total", "$1,200.50")).toBeNull();
		expect(problem("count", "some")).toMatch(/number/);
		expect(problem("date", "")).toBeNull();
	});

	it("finds the next record to review, wrapping round", () => {
		const cases = [{ reviewed: false }, {}, { reviewed: false }, {}];
		expect(nextToReview(cases, 0)).toBe(2);
		expect(nextToReview(cases, 2)).toBe(0);
		expect(nextToReview([{}, {}], 0)).toBeNull();
	});
});
