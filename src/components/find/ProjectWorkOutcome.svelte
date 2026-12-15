<script lang="ts">
	import type { Snippet } from "svelte";

	let { label, text, detail, accent = false, action }: {
		label: string;
		text: string;
		detail?: string;
		accent?: boolean;
		action?: Snippet;
	} = $props();
</script>

<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5 {accent
	? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
	: 'border-slate-200 bg-slate-50 dark:border-gray-700 dark:bg-gray-950/40'}">
	<div class="min-w-0">
		<p class="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</p>
		<p class="mt-0.5 break-words text-sm font-semibold">{text}</p>
		{#if detail}<p class="mt-0.5 break-words text-xs text-slate-600 dark:text-slate-300">{detail}</p>{/if}
	</div>
	{#if action}{@render action()}{/if}
</div>
