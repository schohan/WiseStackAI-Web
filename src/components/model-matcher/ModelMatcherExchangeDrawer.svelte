<script lang="ts">
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import type { ProviderUsage } from "../../lib/provider-usage";

	interface Props {
		open: boolean;
		modelName: string;
		provider?: string;
		prompt: string;
		context?: string;
		response: string;
		latencyMs?: number;
		tokenCount?: number;
		usage?: ProviderUsage;
		matchHref: string;
		canEdit?: boolean;
		onedit?: () => void;
		onclose: () => void;
	}

	let {
		open,
		modelName,
		provider = "",
		prompt,
		context = "",
		response,
		latencyMs,
		tokenCount,
		usage,
		matchHref,
		canEdit = false,
		onedit,
		onclose,
	}: Props = $props();

	let closeButton = $state<HTMLButtonElement | null>(null);

	function onKeydown(event: KeyboardEvent) {
		if (open && event.key === "Escape") onclose();
	}

	$effect(() => {
		if (!open || typeof document === "undefined") return;
		const previous = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		closeButton?.focus();
		return () => {
			document.body.style.overflow = previous;
		};
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<div class="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="matcher-exchange-title">
		<div
			class="absolute inset-0 bg-black/40"
			role="presentation"
			onclick={onclose}
		></div>

		<aside
			class="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-elevated dark:bg-gray-900 animate-matcher-slide-in"
		>
			<div
				class="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-gray-800"
			>
				<div class="min-w-0">
					<p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
						Winner
					</p>
					<h2 id="matcher-exchange-title" class="mt-1 text-lg font-semibold text-slate-900 dark:text-white">
						{modelName}
					</h2>
					{#if provider}
						<p class="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{provider}</p>
					{/if}
				</div>
				<button
					type="button"
					bind:this={closeButton}
					class="shrink-0 rounded-md p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
					onclick={onclose}
					aria-label="Close"
				>
					<svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<div class="flex-1 space-y-5 overflow-y-auto px-5 py-4">
				<section>
					<h3 class="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
						Prompt
					</h3>
					<p class="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{prompt}</p>
				</section>

				{#if context.trim()}
					<section>
						<h3 class="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
							Context
						</h3>
						<p class="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{context}</p>
					</section>
				{/if}

				<section>
					<h3 class="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
						Winning response
					</h3>
					<p class="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{response}</p>
					<div class="mt-3">
						<ResponseUsage
							{latencyMs}
							usage={usage ?? (tokenCount != null ? { totalTokens: tokenCount } : undefined)}
						/>
					</div>
				</section>
			</div>

			<div class="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 dark:border-gray-800">
				{#if canEdit}
					<button
						type="button"
						class="text-sm font-medium text-primary hover:underline"
						onclick={() => onedit?.()}
					>
						Edit
					</button>
				{/if}
				<a href={matchHref} class="ml-auto text-sm font-medium text-primary hover:underline">Open match</a>
			</div>
		</aside>
	</div>
{/if}

<style>
	@keyframes matcherSlideIn {
		from {
			transform: translateX(100%);
		}
		to {
			transform: translateX(0);
		}
	}

	.animate-matcher-slide-in {
		animation: matcherSlideIn 0.22s ease-out;
	}
</style>
