<script lang="ts">
	interface Props {
		orgId: string;
		evaluationId: string;
		evaluationName: string;
	}

	let { orgId, evaluationId, evaluationName }: Props = $props();

	let open = $state(false);

	function exportUrl(format: "csv" | "json"): string {
		return `/api/orgs/${orgId}/evaluations/${evaluationId}/export?format=${format}`;
	}

	function handleExport(format: "csv" | "json") {
		const a = document.createElement("a");
		a.href = exportUrl(format);
		a.download = `${evaluationName.replace(/\s+/g, "_")}_results.${format}`;
		a.click();
		open = false;
	}

	function handleClickOutside(e: MouseEvent) {
		const target = e.target as HTMLElement;
		if (!target.closest(".export-menu")) {
			open = false;
		}
	}
</script>

<svelte:window onclick={handleClickOutside} />

<div class="export-menu relative">
	<button
		class="btn btn--secondary"
		onclick={() => (open = !open)}
		aria-haspopup="true"
		aria-expanded={open}
	>
		<svg class="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
		</svg>
		Export
		<svg class="w-3 h-3 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
		</svg>
	</button>

	{#if open}
		<div class="absolute right-0 mt-1 w-44 bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-md shadow-lg z-50">
			<button
				class="w-full text-left px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700/50 rounded-t-md flex items-center gap-2"
				onclick={() => handleExport("csv")}
			>
				<svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
				</svg>
				Export as CSV
			</button>
			<button
				class="w-full text-left px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700/50 rounded-b-md flex items-center gap-2"
				onclick={() => handleExport("json")}
			>
				<svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5" />
				</svg>
				Export as JSON
			</button>
		</div>
	{/if}
</div>
