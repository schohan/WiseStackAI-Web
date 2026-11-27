<script lang="ts">
	interface Props {
		compact?: boolean;
	}

	let { compact = false }: Props = $props();

	let expanded = $state(false);

	function toggle() {
		expanded = !expanded;
	}
</script>

<div class="flex flex-col items-end gap-2">
	<button
		type="button"
		class="inline-flex items-center justify-center rounded-full p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-gray-800 transition-colors"
		aria-label="Billing help"
		aria-expanded={expanded}
		aria-controls="billing-help-panel"
		onclick={toggle}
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

	{#if expanded}
		<div
			id="billing-help-panel"
			class="w-full max-w-md rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50/90 dark:bg-gray-900/60 {compact
				? 'p-3'
				: 'p-4'}"
			role="note"
		>
			<p class="text-sm font-medium text-slate-900 dark:text-white mb-2">
				How billing works
			</p>
			<ul class="text-sm text-slate-600 dark:text-slate-400 space-y-2 list-disc pl-4">
				<li>
					<strong class="font-medium text-slate-800 dark:text-slate-200">Plans</strong>
					set how many scenario workspaces your organization can create (Free: 1, Starter: 5,
					Growth: 50, Enterprise: unlimited).
				</li>
				<li>
					<strong class="font-medium text-slate-800 dark:text-slate-200">Credits</strong>
					pay for evaluation runs. Usage depends on models, dataset size, and metrics — there is
					no fixed “credits per run” rate.
				</li>
				<li>
					Buy credits anytime. Enable <strong class="font-medium text-slate-800 dark:text-slate-200">auto
					top-off</strong> to purchase a pack automatically when your balance drops below a
					threshold.
				</li>
			</ul>
			<button
				type="button"
				class="mt-3 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
				onclick={toggle}
			>
				Close
			</button>
		</div>
	{/if}
</div>
