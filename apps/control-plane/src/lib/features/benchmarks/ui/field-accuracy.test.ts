import { describe, expect, it } from "vitest";
import { fieldGridRows } from "./field-accuracy";

describe("fieldGridRows", () => {
	it("builds one row per field and marks the best model", () => {
		const rows = fieldGridRows([
			{ modelId: "a", name: "A", scores: { field_accuracy: 0.8, "field:total": 1, "field:date": 0.5 } },
			{ modelId: "b", name: "B", scores: { field_accuracy: 0.6, "field:total": 0.75, "field:date": 0.5, "field:merchant": 1 } },
		]);
		expect(rows.map((row) => row.field)).toEqual(["total", "date", "merchant"]);
		expect(rows[0].cells).toEqual([
			{ modelId: "a", value: 1, best: true },
			{ modelId: "b", value: 0.75, best: false },
		]);
		// Ties mark every top value; a missing value is null, never best.
		expect(rows[1].cells.map((cell) => cell.best)).toEqual([true, true]);
		expect(rows[2].cells[0]).toEqual({ modelId: "a", value: null, best: false });
	});

	it("returns no rows without field scores, and marks nothing for a single model", () => {
		expect(fieldGridRows([{ modelId: "a", name: "A", scores: { accuracy: 1 } }])).toEqual([]);
		expect(fieldGridRows([{ modelId: "a", name: "A", scores: { "field:total": 1 } }])[0].cells[0].best).toBe(false);
	});
});
