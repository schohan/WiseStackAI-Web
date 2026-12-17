<script lang="ts">
	/** Where this benchmark stands: Dataset → Models → Run → Review → Approve. */
	import { benchmarkSteps, type BenchmarkStepInput } from "./benchmark-steps";

	let { benchmark }: { benchmark: BenchmarkStepInput } = $props();

	const steps = $derived(benchmarkSteps(benchmark));
</script>

<nav aria-label="Benchmark steps" class="mb-6">
	<ol class="flex flex-wrap items-start gap-2">
		{#each steps as step, index (step.id)}
			<li class="flex items-center gap-2" aria-current={step.state === "current" ? "step" : undefined}>
				<span
					class="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium
						{step.state === 'current'
						? 'bg-brand-600 text-white'
						: step.state === 'done'
							? 'bg-slate-100 text-slate-700 dark:bg-gray-800 dark:text-slate-300'
							: 'text-slate-500 dark:text-slate-400'}"
				>
					<span
						class="flex h-5 w-5 items-center justify-center rounded-full text-[10px]
							{step.state === 'current' ? 'bg-white/20' : 'bg-slate-200 dark:bg-gray-700'}"
						aria-hidden="true"
					>
						{step.state === "done" ? "✓" : index + 1}
					</span>
					{step.label}
					{#if step.state === "done"}<span class="sr-only">(done)</span>{/if}
					{#if step.detail}<span class="font-normal opacity-90">· {step.detail}</span>{/if}
				</span>
				{#if index < steps.length - 1}<span class="text-slate-300 dark:text-gray-600" aria-hidden="true">→</span>{/if}
			</li>
		{/each}
	</ol>
</nav>
