<script lang="ts">
	interface Props {
		status: string;
		progress: number;
		message?: string;
		errorMessage?: string;
		oncancel?: () => void;
	}

	let { status, progress, message, errorMessage, oncancel }: Props = $props();

	const phaseLabel = $derived.by(() => {
		switch (status) {
			case "queued":
				return "Queued";
			case "parsing":
				return "Parsing documents";
			case "generating":
				return "Generating goldens";
			case "ready_for_review":
				return "Ready for review";
			case "failed":
				return "Failed";
			case "cancelled":
				return "Cancelled";
			default:
				return status;
		}
	});
</script>

<div class="card p-5 space-y-3">
	<div class="flex items-center justify-between">
		<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{phaseLabel}</h2>
		{#if oncancel && status !== "ready_for_review" && status !== "failed" && status !== "cancelled"}
			<button type="button" class="text-xs text-slate-500 hover:text-red-500" onclick={oncancel}>
				Cancel
			</button>
		{/if}
	</div>

	<div class="h-2 bg-slate-100 dark:bg-gray-800 rounded-full overflow-hidden">
		<div
			class="h-full bg-blue-500 transition-all duration-300"
			style="width: {Math.round(progress * 100)}%"
		></div>
	</div>

	{#if message}
		<p class="text-xs text-slate-500">{message}</p>
	{/if}
	{#if errorMessage}
		<p class="text-sm text-red-600">{errorMessage}</p>
	{/if}
</div>
