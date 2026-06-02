<script lang="ts">
	interface Props {
		compact?: boolean;
		dismissible?: boolean;
		/** When true, only a help icon shows until the user opens the explainer. */
		iconTrigger?: boolean;
	}

	let { compact = false, dismissible = true, iconTrigger = false }: Props = $props();

	const storageKey = "ws-find-explainer-dismissed";
	let dismissed = $state(false);
	let expanded = $state(false);

	$effect(() => {
		if (typeof sessionStorage === "undefined") return;
		dismissed = sessionStorage.getItem(storageKey) === "1";
	});

	function dismiss() {
		dismissed = true;
		expanded = false;
		if (typeof sessionStorage !== "undefined") {
			sessionStorage.setItem(storageKey, "1");
		}
	}

	function toggleExpanded() {
		expanded = !expanded;
	}
</script>

{#if !dismissed}
	<div
		class={iconTrigger
			? expanded
				? "flex flex-col gap-3 w-full min-w-0"
				: "flex flex-col items-end gap-3 min-w-0"
			: undefined}
	>
	{#if iconTrigger && !expanded}
		<button
			type="button"
			class="inline-flex items-center justify-center rounded-full p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-gray-800 transition-colors"
			aria-label="What is a scenario workspace?"
			aria-expanded="false"
			aria-controls="workspace-flow-explainer"
			onclick={toggleExpanded}
		>
			<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
				/>
			</svg>
		</button>
	{:else if !iconTrigger || expanded}
	<div
		id={iconTrigger ? "workspace-flow-explainer" : undefined}
		class="rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/80 dark:bg-gray-900/40 w-full {compact
			? 'p-3'
			: 'p-4'}"
		role="note"
		aria-label="How scenario workspaces work"
		aria-expanded={iconTrigger ? "true" : undefined}
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				{#if compact}
					<p class="text-sm text-slate-700 dark:text-slate-300">
						A <strong class="font-medium">workspace</strong> holds your model selections, evaluation runs on
						your data, saved production models, and drift watch across application scenarios.
					</p>
				{:else}
					<p class="text-sm font-medium text-slate-900 dark:text-white mb-1">
						What is a scenario workspace?
					</p>
					<p class="text-sm text-slate-600 dark:text-slate-400 mb-3">
						Each workspace groups your saved progress for application scenarios (e.g. PII detection,
						summarization). Everything below stays linked so you can resume without starting over.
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
								><strong class="text-slate-800 dark:text-slate-200">Models</strong> — candidate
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
				<div class="flex shrink-0 items-center gap-1">
					{#if iconTrigger}
						<button
							type="button"
							class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1"
							aria-label="Collapse explanation"
							onclick={toggleExpanded}
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M19 9l-7 7-7-7"
								/>
							</svg>
						</button>
					{/if}
					<button
						type="button"
						class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1"
						aria-label="Dismiss explanation"
						onclick={dismiss}
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M6 18L18 6M6 6l12 12"
							/>
						</svg>
					</button>
				</div>
			{/if}
		</div>
	</div>
	{/if}
	</div>
{/if}
