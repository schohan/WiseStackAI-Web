<script lang="ts">
	export interface JourneySelectionRow {
		key: string;
		label: string;
		value: string | null;
		/** When true, show a placeholder for an in-progress step. */
		pending?: boolean;
	}

	interface Props {
		rows: JourneySelectionRow[];
	}

	let { rows }: Props = $props();

	const visibleRows = $derived(
		rows.filter((row) => (row.value != null && row.value !== "") || row.pending),
	);
</script>

{#if visibleRows.length > 0}
	<aside
		class="mb-6 card p-4 border-slate-200 dark:border-gray-700"
		aria-label="Selections made in this journey"
	>
		<p class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-3">
			Your selections
		</p>
		<dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{#each visibleRows as row (row.key)}
				<div class="min-w-0">
					<dt class="text-xs text-slate-500 dark:text-slate-400">{row.label}</dt>
					<dd class="text-sm font-medium text-slate-900 dark:text-white mt-0.5 truncate">
						{#if row.value}
							{row.value}
						{:else}
							<span class="text-slate-400 dark:text-slate-500 font-normal">Not selected yet</span>
						{/if}
					</dd>
				</div>
			{/each}
		</dl>
	</aside>
{/if}
