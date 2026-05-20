<script lang="ts">
	import { FIND_ROUTES } from "../../lib/find";

	interface Props {
		selectedCount: number;
		totalCount: number;
		saving?: boolean;
		onSaveShortlist: () => void;
		onEvaluate: () => void;
	}

	let {
		selectedCount,
		totalCount,
		saving = false,
		onSaveShortlist,
		onEvaluate,
	}: Props = $props();

	const hasSelection = $derived(selectedCount > 0);
</script>

<div
	class="shrink-0 border-t border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3 sm:px-5"
	role="region"
	aria-label="Shortlist actions"
>
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center">
		<div class="min-w-0 flex-1">
			<p class="text-sm font-medium text-slate-900 dark:text-white">
				{selectedCount} of {totalCount} selected
			</p>
			<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
				{#if hasSelection}
					Save your shortlist or evaluate on your golden dataset.
				{:else}
					Select at least one model to continue.
				{/if}
			</p>
		</div>
		<div class="flex flex-col-reverse sm:flex-row sm:items-center gap-2 shrink-0">
			<a href={FIND_ROUTES.new} class="btn btn--ghost text-sm justify-center">Change scenario</a>
			<button
				type="button"
				class="btn btn--secondary text-sm"
				disabled={saving || !hasSelection}
				onclick={onSaveShortlist}
			>
				{saving ? "Saving…" : "Save shortlist"}
			</button>
			<button
				type="button"
				class="btn btn--primary text-sm"
				disabled={saving || !hasSelection}
				onclick={onEvaluate}
			>
				Evaluate on my data ({selectedCount})
			</button>
		</div>
	</div>
</div>
