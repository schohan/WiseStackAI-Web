<script lang="ts">
	interface Props {
		status: string;
		progress: number;
		errorMessage?: string;
		oncancel?: () => void;
	}

	let { status, progress, errorMessage, oncancel }: Props = $props();

	const LABELS: Record<string, string> = {
		queued: "Waiting to start",
		parsing: "Reading your documents",
		generating: "Writing questions",
		ready_for_review: "Ready to review",
		failed: "Generation failed",
		cancelled: "Generation cancelled",
		committed: "Saved",
	};
	const running = $derived(["queued", "parsing", "generating"].includes(status));
</script>

<section class="panel space-y-3" aria-live="polite">
	<div class="flex items-center justify-between gap-3">
		<h3 class="section-title">{LABELS[status] ?? status}</h3>
		{#if oncancel && running}
			<button type="button" class="btn btn--ghost btn--sm" onclick={oncancel}>Cancel generation</button>
		{/if}
	</div>
	{#if running}
		<div class="meter"><div class="meter-fill" style="width: {Math.round(progress * 100)}%"></div></div>
	{/if}
	{#if errorMessage}<p class="text-sm text-danger">{errorMessage}</p>{/if}
</section>
