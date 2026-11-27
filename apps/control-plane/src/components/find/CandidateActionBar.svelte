<script lang="ts">
	import { FIND_ROUTES, startEvaluationHref } from "../../lib/find";

	interface Props {
		workspaceId: string;
		selectedCount: number;
		totalCount: number;
		saving?: boolean;
		/** Rough credit estimate per model when dataset size unknown (1 credit per model×sample). */
		estimatedCreditsHint?: string | null;
		onSaveModelSelection: () => void | Promise<boolean>;
		onEvaluate: () => void;
		onEvaluateAll: () => void;
		onSkipEvaluation: () => void | Promise<boolean>;
	}

	let {
		workspaceId,
		selectedCount,
		totalCount,
		saving = false,
		estimatedCreditsHint = null,
		onSaveModelSelection,
		onEvaluate,
		onEvaluateAll,
		onSkipEvaluation,
	}: Props = $props();

	let showEvaluateAllConfirm = $state(false);

	const hasSelection = $derived(selectedCount > 0);
	const canEvaluateAll = $derived(totalCount > 0 && selectedCount < totalCount);
</script>

<div
	class="shrink-0 border-t border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3 sm:px-5"
	role="region"
	aria-label="Model selection actions"
>
	<div class="flex flex-col gap-3">
		<div class="flex flex-col sm:flex-row sm:items-center gap-3">
			<div class="min-w-0 flex-1">
				<p class="text-sm font-medium text-slate-900 dark:text-white">
					{selectedCount} of {totalCount} selected
				</p>
				<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
					{#if hasSelection}
						Save your model selection, evaluate on your golden dataset, or skip evaluation and return later.
					{:else}
						Select at least one model to continue.
					{/if}
				</p>
				{#if estimatedCreditsHint && hasSelection}
					<p class="text-xs text-amber-700 dark:text-amber-300 mt-1">{estimatedCreditsHint}</p>
				{/if}
			</div>
			<div class="flex flex-col-reverse sm:flex-row sm:items-center gap-2 shrink-0">
				<a href={FIND_ROUTES.workspaceEvaluations(workspaceId)} class="btn btn--ghost text-sm justify-center sm:hidden">
					Back to evaluations
				</a>
				<button
					type="button"
					class="btn btn--ghost text-sm"
					disabled={saving || !hasSelection}
					onclick={onSkipEvaluation}
				>
					Skip evaluation
				</button>
				<button
					type="button"
					class="btn btn--secondary text-sm"
					disabled={saving || !hasSelection}
					onclick={onSaveModelSelection}
				>
					{saving ? "Saving…" : "Save selection"}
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
		<div class="flex flex-wrap items-center gap-2 text-xs border-t border-slate-100 dark:border-gray-800 pt-2">
			<a href={FIND_ROUTES.workspaceEvaluations(workspaceId)} class="text-slate-500 hover:text-primary hidden sm:inline">
				Back to evaluations
			</a>
			<span class="text-slate-300 dark:text-gray-600 hidden sm:inline" aria-hidden="true">·</span>
			<a
				href={startEvaluationHref(workspaceId, { returnTo: "evaluations" })}
				class="text-slate-500 hover:text-primary hidden sm:inline"
			>
				New evaluation
			</a>
			{#if canEvaluateAll}
				<span class="text-slate-300 dark:text-gray-600 hidden sm:inline" aria-hidden="true">·</span>
				<button
					type="button"
					class="text-primary hover:underline font-medium"
					disabled={saving}
					onclick={() => (showEvaluateAllConfirm = true)}
				>
					Evaluate all {totalCount} matches…
				</button>
			{/if}
		</div>
	</div>
</div>

{#if showEvaluateAllConfirm}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
		role="dialog"
		aria-modal="true"
		aria-labelledby="evaluate-all-title"
	>
		<div class="card p-5 max-w-md w-full shadow-xl">
			<h2 id="evaluate-all-title" class="text-base font-semibold text-slate-900 dark:text-white mb-2">
				Evaluate all matching models?
			</h2>
			<p class="text-sm text-slate-600 dark:text-slate-400 mb-4">
				This will select all {totalCount} models and start an evaluation. Larger runs use more credits
				(one credit per model × dataset sample).
			</p>
			<div class="flex justify-end gap-2">
				<button
					type="button"
					class="btn btn--ghost text-sm"
					onclick={() => (showEvaluateAllConfirm = false)}
				>
					Cancel
				</button>
				<button
					type="button"
					class="btn btn--primary text-sm"
					onclick={() => {
						showEvaluateAllConfirm = false;
						onEvaluateAll();
					}}
				>
					Evaluate all {totalCount}
				</button>
			</div>
		</div>
	</div>
{/if}
