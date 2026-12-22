export type SortDirection = "asc" | "desc";
export interface TableSort {
	key: string;
	direction: SortDirection;
}

/** Clicking a column header: its best-first direction, then the reverse, then the table's own order. */
export function nextSort(current: TableSort | null, key: string, first: SortDirection): TableSort | null {
	if (current?.key !== key) return { key, direction: first };
	if (current.direction === first) return { key, direction: first === "asc" ? "desc" : "asc" };
	return null;
}

/** Rows by `value`. Ties keep the order they came in, and rows without a value stay last both ways. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => number | string | null, direction: SortDirection): T[] {
	const sign = direction === "asc" ? 1 : -1;
	return rows
		.map((row) => ({ row, value: value(row) }))
		.sort((a, b) => {
			if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null);
			if (typeof a.value === "string" || typeof b.value === "string") {
				return sign * String(a.value).localeCompare(String(b.value), "en", { numeric: true, sensitivity: "base" });
			}
			return sign * (a.value - b.value);
		})
		.map((item) => item.row);
}
