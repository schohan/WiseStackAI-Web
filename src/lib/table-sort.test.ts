import { describe, expect, it } from "vitest";
import { nextSort, sortRows } from "./table-sort";

describe("nextSort", () => {
	it("goes best first, reversed, then back to the table's own order", () => {
		const first = nextSort(null, "cost", "asc");
		expect(first).toEqual({ key: "cost", direction: "asc" });
		const second = nextSort(first, "cost", "asc");
		expect(second).toEqual({ key: "cost", direction: "desc" });
		expect(nextSort(second, "cost", "asc")).toBeNull();
	});

	it("starts over on another column", () => {
		expect(nextSort({ key: "cost", direction: "desc" }, "score", "desc")).toEqual({ key: "score", direction: "desc" });
	});
});

describe("sortRows", () => {
	const rows = [{ id: "a", n: 2 }, { id: "b", n: null }, { id: "c", n: 10 }, { id: "d", n: 2 }];
	const ids = (list: { id: string }[]) => list.map((row) => row.id).join("");

	it("sorts numbers, keeping ties in order and missing values last both ways", () => {
		expect(ids(sortRows(rows, (row) => row.n, "asc"))).toBe("adcb");
		expect(ids(sortRows(rows, (row) => row.n, "desc"))).toBe("cadb");
		expect(ids(rows)).toBe("abcd");
	});

	it("sorts names as people read them", () => {
		const names = ["GPT-10", "gpt-5.5", "Auto Router"];
		expect(sortRows(names, (name) => name, "asc")).toEqual(["Auto Router", "gpt-5.5", "GPT-10"]);
	});
});
