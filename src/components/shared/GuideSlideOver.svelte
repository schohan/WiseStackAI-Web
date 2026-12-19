<script lang="ts">
	import type { Snippet } from "svelte";

	interface Props {
		open: boolean;
		title: string;
		subtitle?: string;
		/** Wider panel for records that do not fit the guide width. */
		wide?: boolean;
		/** Buttons beside Close that stay in view, e.g. Previous and Next. */
		actions?: Snippet;
		/** The content goes back to its top when this changes. */
		contentKey?: unknown;
		onclose: () => void;
		children: Snippet;
	}

	let { open, title, subtitle, wide = false, actions, contentKey, onclose, children }: Props = $props();

	let closeButton = $state<HTMLButtonElement | null>(null);
	let content = $state<HTMLDivElement | null>(null);

	$effect(() => {
		void contentKey;
		content?.scrollTo(0, 0);
	});

	function onWindowKey(e: KeyboardEvent) {
		if (open && e.key === "Escape") onclose();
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

<svelte:window onkeydown={onWindowKey} />

{#if open}
	<div class="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
		<div
			class="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
			role="button"
			tabindex="-1"
			aria-label="Close"
			onclick={onclose}
			onkeydown={onWindowKey}
		></div>

		<aside
			class="relative flex h-full w-full {wide
				? 'max-w-2xl'
				: 'max-w-md'} flex-col bg-surface shadow-elevated animate-guide-slide-in"
			aria-labelledby="guide-slide-over-title"
		>
			<div
				class="sticky top-0 z-10 bg-surface border-b border-line px-5 py-4 flex items-start justify-between gap-3"
			>
				<div class="mr-auto min-w-0">
					<h2 id="guide-slide-over-title" class="text-lg font-semibold text-ink">
						{title}
					</h2>
					{#if subtitle}
						<p class="text-sm text-ink-subtle mt-0.5">{subtitle}</p>
					{/if}
				</div>
				{@render actions?.()}
				<button
					type="button"
					bind:this={closeButton}
					class="p-2 text-ink-subtle hover:text-ink rounded-md shrink-0"
					onclick={onclose}
					aria-label="Close"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<div bind:this={content} class="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm text-ink-muted space-y-5">
				{@render children()}
			</div>
		</aside>
	</div>
{/if}

<style>
	@keyframes guideSlideIn {
		from {
			transform: translateX(100%);
		}
		to {
			transform: translateX(0);
		}
	}

	.animate-guide-slide-in {
		animation: guideSlideIn 0.22s ease-out;
	}
</style>
