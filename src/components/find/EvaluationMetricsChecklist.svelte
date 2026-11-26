<script lang="ts">
	import { EVALUATION_METRIC_DEFINITIONS } from "../../lib/features/evaluations/workflows/runs/evaluation.schema";
	import { TICKET_ROUTING_METRICS } from "../../lib/features/evaluations/workflows/runs/ticket-routing";
	import type { GoldenDatasetCaseKind } from "../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";

	interface Props {
		suggestedMetrics?: string[];
		selectedMetrics?: string[];
		disabled?: boolean;
		taskKinds?: GoldenDatasetCaseKind[];
		includeRetrieverMetrics?: boolean;
		onchange?: (metrics: string[]) => void;
	}

	let {
		suggestedMetrics = [],
		selectedMetrics = $bindable<string[]>([]),
		disabled = false,
		taskKinds = [],
		includeRetrieverMetrics = false,
		onchange,
	}: Props = $props();

	const knownMetrics = $derived(
		EVALUATION_METRIC_DEFINITIONS.filter(
			(metric) =>
				(includeRetrieverMetrics || metric.scope !== "retriever") &&
				(!Object.hasOwn(TICKET_ROUTING_METRICS, metric.id) || suggestedMetrics.includes(metric.id)) &&
				(taskKinds.length === 0 ||
					taskKinds.some((kind) => (metric.applicableKinds as readonly GoldenDatasetCaseKind[]).includes(kind))),
		).map((metric) => metric.id),
	);
	const extraSuggested = $derived(
		suggestedMetrics.filter(
			(m) => !knownMetrics.some((k) => k.toLowerCase() === m.toLowerCase()),
		),
	);

	const allOptions = $derived([...knownMetrics, ...extraSuggested]);

	function toggle(metric: string) {
		if (disabled) return;
		const key = metric.toLowerCase();
		const has = selectedMetrics.some((m) => m.toLowerCase() === key);
		const next = has
			? selectedMetrics.filter((m) => m.toLowerCase() !== key)
			: [...selectedMetrics, metric];
		selectedMetrics = next;
		onchange?.(next);
	}

	function isSelected(metric: string): boolean {
		const key = metric.toLowerCase();
		return selectedMetrics.some((m) => m.toLowerCase() === key);
	}

	function formatLabel(metric: string): string {
		return EVALUATION_METRIC_DEFINITIONS.find((item) => item.id === metric)?.label
			?? metric
				.replace(/([A-Z])/g, " $1")
				.replace(/_/g, " ")
				.replace(/^\w/, (c) => c.toUpperCase())
				.trim();
	}
</script>

<div class="space-y-3">
	<div>
		<p class="text-sm font-medium text-slate-900 dark:text-white">Evaluation metrics</p>
		<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
			{#if suggestedMetrics.length}
				Suggested from your dataset. Add or remove metrics before running.
			{:else}
				Select at least one metric to score this run.
			{/if}
		</p>
	</div>

	<div class="flex flex-wrap gap-2" role="group" aria-label="Evaluation metrics">
		{#each allOptions as metric (metric)}
			<button
				type="button"
				class="badge cursor-pointer select-none transition-colors px-2.5 py-1 text-xs
					{isSelected(metric)
					? 'badge--info'
					: 'bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-gray-700'}
					{disabled ? 'opacity-50 cursor-not-allowed' : ''}"
				disabled={disabled}
				aria-pressed={isSelected(metric)}
				onclick={() => toggle(metric)}
			>
				{formatLabel(metric)}
			</button>
		{/each}
	</div>

	{#if selectedMetrics.length === 0}
		<p class="text-xs text-amber-700 dark:text-amber-300">
			Pick at least one metric to enable Start evaluation.
		</p>
	{/if}
</div>
