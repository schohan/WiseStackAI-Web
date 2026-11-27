<script lang="ts">
	interface Props {
		returnHref: string;
		title?: string;
		description?: string;
		actionLabel?: string;
	}

	let {
		returnHref,
		title = "Return to your evaluation",
		description = "Your progress is saved. Continue where you left off.",
		actionLabel = "Continue evaluation",
	}: Props = $props();
</script>

<div
	class="mb-6 card p-4 border-primary/30 bg-primary/5 dark:bg-primary/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
	role="status"
>
	<div class="min-w-0">
		<p class="text-sm font-medium text-slate-900 dark:text-white">{title}</p>
		<p class="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{description}</p>
	</div>
	<a href={returnHref} class="btn btn--primary text-sm shrink-0">{actionLabel}</a>
</div>
