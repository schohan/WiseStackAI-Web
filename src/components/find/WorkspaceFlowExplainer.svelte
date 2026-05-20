<script lang="ts">
	interface Props {
		compact?: boolean;
		dismissible?: boolean;
	}

	let { compact = false, dismissible = true }: Props = $props();

	const storageKey = "ws-find-explainer-dismissed";
	let dismissed = $state(false);

	$effect(() => {
		if (typeof sessionStorage === "undefined") return;
		dismissed = sessionStorage.getItem(storageKey) === "1";
	});

	function dismiss() {
		dismissed = true;
		if (typeof sessionStorage !== "undefined") {
			sessionStorage.setItem(storageKey, "1");
		}
	}
</script>

{#if !dismissed}
	<div
		class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 {compact
			? 'p-3'
			: 'p-4'}"
		role="note"
		aria-label="How scenario workspaces work"
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				{#if compact}
					<p class="text-sm text-slate-700 dark:text-slate-300">
						A <strong class="font-medium">scenario workspace</strong> holds your shortlist, evaluation
						runs on your data, saved production model, and drift watch — all for one use case.
					</p>
				{:else}
					<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
						What is a scenario workspace?
					</p>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
						Each workspace is your saved progress for one application scenario (e.g. PII detection).
						Everything below stays linked so you can resume without starting over.
					</p>
					<ol
						class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs text-slate-600 dark:text-slate-400"
					>
						<li class="flex gap-2 items-start">
							<span
								class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 font-semibold"
								>1</span
							>
							<span
								><strong class="text-slate-800 dark:text-slate-200">Shortlist</strong> — candidate
								models from the registry</span
							>
						</li>
						<li class="flex gap-2 items-start">
							<span
								class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 font-semibold"
								>2</span
							>
							<span
								><strong class="text-slate-800 dark:text-slate-200">Evaluation</strong> — proof run
								on your golden dataset (optional)</span
							>
						</li>
						<li class="flex gap-2 items-start">
							<span
								class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 font-semibold"
								>3</span
							>
							<span
								><strong class="text-slate-800 dark:text-slate-200">Saved model</strong> — production
								choice from results</span
							>
						</li>
						<li class="flex gap-2 items-start">
							<span
								class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 font-semibold"
								>4</span
							>
							<span
								><strong class="text-slate-800 dark:text-slate-200">Drift watch</strong> — alerts when
								better options appear</span
							>
						</li>
					</ol>
				{/if}
			</div>
			{#if dismissible}
				<button
					type="button"
					class="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1"
					aria-label="Dismiss explanation"
					onclick={dismiss}
				>
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M6 18L18 6M6 6l12 12"
						/>
					</svg>
				</button>
			{/if}
		</div>
	</div>
{/if}
