<script lang="ts">
	import type { StageView } from "../../lib/find/workspace-stages";

	let { stage }: { stage: StageView } = $props();
</script>

<div class="rounded-xl border border-slate-200 bg-slate-50 px-6 py-8 text-center dark:border-gray-700 dark:bg-gray-900">
	<svg class="mx-auto size-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
		<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
	</svg>
	<p class="mt-2 text-sm font-medium text-slate-900 dark:text-white">
		{stage.state === "no-access" ? `${stage.label} isn't available to you` : `${stage.label} is locked`}
	</p>
	<p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{stage.reason}</p>
	{#if stage.unlock}
		<a href={stage.unlock.href} class="btn btn--primary mt-4 text-sm">{stage.unlock.label}</a>
	{/if}
</div>
