<script lang="ts">
	import GeneratedOutput from "../shared/GeneratedOutput.svelte";
	import type { QuickCompareOutput } from "../../lib/quick-compare-api";
	import ResponseUsage from "../shared/ResponseUsage.svelte";
	import type { ProviderUsage } from "../../lib/provider-usage";

	interface Props {
		open: boolean;
		modelName: string;
		provider?: string;
		prompt: string;
		context?: string;
		response: string;
		assets?: QuickCompareOutput["assets"];
		latencyMs?: number;
		tokenCount?: number;
		usage?: ProviderUsage;
		matchHref: string;
		onclose: () => void;
	}

	let {
		open,
		modelName,
		provider = "",
		prompt,
		context = "",
		response,
		assets,
		latencyMs,
		tokenCount,
		usage,
		matchHref,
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
			class="relative z-10 flex h-full w-full max-w-xl flex-col bg-surface shadow-elevated animate-matcher-slide-in"
		>
			<div
				class="flex items-start justify-between gap-3 border-b border-line px-5 py-4"
			>
				<div class="min-w-0">
					<p class="text-xs font-medium text-ink-muted">Best Match</p>
					<h2 id="matcher-exchange-title" class="mt-1 text-lg font-semibold text-ink">
						{modelName}
					</h2>
					{#if provider}
						<p class="mt-0.5 text-sm text-ink-muted">{provider}</p>
					{/if}
				</div>
				<button
					type="button"
					bind:this={closeButton}
					class="shrink-0 rounded-md p-2 text-ink-subtle hover:text-ink"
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
					<h3 class="text-xs font-medium text-ink-muted">Prompt</h3>
					<p class="mt-2 whitespace-pre-wrap text-sm text-ink-muted">{prompt}</p>
				</section>

				{#if context.trim()}
					<section>
						<h3 class="text-xs font-medium text-ink-muted">Context</h3>
						<p class="mt-2 whitespace-pre-wrap text-sm text-ink-muted">{context}</p>
					</section>
				{/if}

				<section>
					<h3 class="text-xs font-medium text-ink-muted">Response</h3>
					{#if assets?.length}<div class="mt-2"><GeneratedOutput {assets} /></div>{/if}
					{#if response}<p class="mt-2 whitespace-pre-wrap text-sm text-ink-muted">{response}</p>{/if}
					<div class="mt-3">
						<ResponseUsage
							{latencyMs}
							usage={usage ?? (tokenCount != null ? { totalTokens: tokenCount } : undefined)}
						/>
					</div>
				</section>
			</div>

			<div class="flex items-center justify-between gap-3 border-t border-line px-5 py-4">
				<a href={matchHref} class="ml-auto text-sm font-medium link">View comparison</a>
			</div>
		</aside>
	</div>
{/if}

<style>
	@keyframes quickCompareSlideIn {
		from {
			transform: translateX(100%);
		}
		to {
			transform: translateX(0);
		}
	}

	.animate-matcher-slide-in {
		animation: quickCompareSlideIn 0.22s ease-out;
	}
</style>
