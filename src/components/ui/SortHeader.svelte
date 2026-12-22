<script lang="ts">
	import type { Snippet } from "svelte";
	import { nextSort, type SortDirection, type TableSort } from "../../lib/table-sort";

	/** A table column header that sorts: best first, then reversed, then back to the table's own order. */
	interface Props {
		key: string;
		sort: TableSort | null;
		onSort: (sort: TableSort | null) => void;
		/** Which way is best first: "desc" for scores, "asc" for names, cost and time. */
		first?: SortDirection;
		align?: "left" | "right";
		class?: string;
		children: Snippet;
	}

	let { key, sort, onSort, first = "desc", align = "right", class: className = "", children }: Props = $props();
	const direction = $derived(sort?.key === key ? sort.direction : null);
</script>

<th scope="col" class={className} aria-sort={direction ? (direction === "asc" ? "ascending" : "descending") : "none"}>
	<button type="button" class="sort-header {align === 'right' ? 'sort-header--right' : ''}" onclick={() => onSort(nextSort(sort, key, first))}>
		<span>{@render children()}</span>
		<span class="sort-header-mark" aria-hidden="true">{direction === "asc" ? "↑" : direction === "desc" ? "↓" : "↕"}</span>
	</button>
</th>
