<script lang="ts">
	/**
	 * One watched thing on the Watches page: its name and status, its switches, and details that open
	 * below. On phones Details sits beside the name and the switches take the second line.
	 */
	import type { Snippet } from "svelte";

	interface Props {
		headingId: string;
		title: string;
		href?: string;
		status: Snippet;
		switches?: Snippet;
		children: Snippet;
		open: boolean;
		/** Opened from an alert link: outlined so it stands out from its neighbours. */
		highlighted?: boolean;
		error?: string | null;
	}

	let { headingId, title, href, status, switches, children, open = $bindable(), highlighted = false, error = null }: Props = $props();
</script>

<section class="panel p-0 {highlighted ? 'outline-2 outline-offset-2 outline-brand-500' : ''}" aria-labelledby={headingId}>
	<div class="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-5">
		<div class="min-w-0 flex-1 sm:basis-56">
			<h4 id={headingId} class="text-sm font-semibold wrap-anywhere">
				{#if href}<a class="hover:underline" {href}>{title}</a>{:else}{title}{/if}
			</h4>
			<div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">{@render status()}</div>
		</div>
		{#if switches}
			<div class="order-last flex basis-full items-center justify-between gap-x-3 sm:order-none sm:basis-auto sm:gap-x-6">{@render switches()}</div>
		{/if}
		<button type="button" class="btn btn--ghost btn--sm" aria-expanded={open} aria-controls="{headingId}-details" aria-label="{open ? 'Hide details' : 'Details'}: {title}" onclick={() => (open = !open)}>
			{open ? "Hide details" : "Details"}
			<svg class="size-4 transition-transform {open ? 'rotate-180' : ''}" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" /></svg>
		</button>
	</div>
	{#if open}
		<div id="{headingId}-details" class="space-y-3 border-t border-line px-4 py-4 sm:px-5">{@render children()}</div>
	{/if}
	{#if error}<p role="alert" class="px-4 pb-3 text-sm text-danger sm:px-5">{error}</p>{/if}
</section>
