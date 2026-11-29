<script lang="ts">
	import { FIND_ROUTES, JOURNEY_STEPS, type JourneyStepId } from "../../lib/find";

	interface Props {
		currentStep: JourneyStepId;
		workspaceId?: string;
		lastBenchmarkId?: string;
	}

	let { currentStep, workspaceId, lastBenchmarkId }: Props = $props();

	const currentIndex = $derived(
		JOURNEY_STEPS.findIndex((step) => step.id === currentStep),
	);

	function stepHref(step: (typeof JOURNEY_STEPS)[number]): string | null {
		if (step.id === "scenario") return FIND_ROUTES.new;
		if (!workspaceId) return null;
		if (step.id === "candidates") return FIND_ROUTES.workspaceBenchmarkNew(workspaceId);
		if (step.id === "evaluate") return FIND_ROUTES.workspaceBenchmarkNew(workspaceId);
		if (step.id === "results" && lastBenchmarkId) {
			return FIND_ROUTES.benchmarkResults(lastBenchmarkId, workspaceId);
		}
		if (step.id === "saved") return FIND_ROUTES.workspaceDecide(workspaceId);
		return null;
	}
</script>

<nav aria-label="Model selection progress" class="mb-6">
	<ol class="flex flex-wrap items-center gap-2 sm:gap-0">
		{#each JOURNEY_STEPS as step, index (step.id)}
			{@const href = stepHref(step)}
			{@const isActive = step.id === currentStep}
			{@const isComplete = index < currentIndex}
			<li class="flex items-center">
				{#if href && (isComplete || isActive)}
					<a
						href={href}
						class="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-colors
							{isActive
							? 'bg-brand-600 text-white hover:bg-brand-500'
							: 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-gray-800 dark:text-slate-300 dark:hover:bg-gray-700'}"
					>
						<span
							class="flex h-5 w-5 items-center justify-center rounded-full text-[10px]
								{isActive ? 'bg-white/20' : 'bg-slate-200 dark:bg-gray-700'}"
						>
							{index + 1}
						</span>
						{step.label}
					</a>
				{:else}
					<span
						class="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium
							{isActive
							? 'bg-brand-600 text-white'
							: isComplete
								? 'text-slate-600 dark:text-slate-400'
								: 'text-slate-400 dark:text-slate-500'}"
						aria-current={isActive ? "step" : undefined}
					>
						<span
							class="flex h-5 w-5 items-center justify-center rounded-full text-[10px]
								{isActive
								? 'bg-white/20'
								: isComplete
									? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
									: 'bg-slate-100 dark:bg-gray-800'}"
						>
							{isComplete ? "✓" : index + 1}
						</span>
						{step.label}
					</span>
				{/if}
				{#if index < JOURNEY_STEPS.length - 1}
					<span class="hidden sm:inline mx-2 text-slate-300 dark:text-gray-600" aria-hidden="true">→</span>
				{/if}
			</li>
		{/each}
	</ol>
	<!-- <p class="text-xs text-slate-500 dark:text-slate-400 mt-2">
		Each step updates your scenario workspace. Benchmarks and saved models stay linked to the same workspace.
	</p> -->
</nav>
