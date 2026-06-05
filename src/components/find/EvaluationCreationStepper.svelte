<script lang="ts">
	import {
		EVALUATION_CREATION_STEPS,
		type EvaluationCreationStepId,
		stepIndex,
	} from "../../lib/find/evaluation-creation-steps";

	interface Props {
		currentStep: EvaluationCreationStepId;
		maxReachableStep?: EvaluationCreationStepId;
	}

	let { currentStep, maxReachableStep = currentStep }: Props = $props();

	const currentIdx = $derived(stepIndex(currentStep));
	const maxIdx = $derived(stepIndex(maxReachableStep));
</script>

<nav aria-label="New evaluation progress" class="mb-8">
	<ol class="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-0">
		{#each EVALUATION_CREATION_STEPS as step, index (step.id)}
			{@const isActive = step.id === currentStep}
			{@const isComplete = index < currentIdx}
			{@const isReachable = index <= maxIdx}
			<li class="flex flex-1 min-w-0 items-start sm:flex-col sm:items-stretch">
				<div class="flex items-center gap-2 sm:flex-col sm:items-start sm:gap-1.5 w-full">
					<div class="flex items-center gap-2 shrink-0">
						<span
							class="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold
								{isActive
								? 'bg-brand-600 text-white'
								: isComplete
									? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
									: isReachable
										? 'bg-slate-200 text-slate-700 dark:bg-gray-700 dark:text-slate-300'
										: 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'}"
							aria-hidden="true"
						>
							{isComplete ? "✓" : index + 1}
						</span>
						{#if index < EVALUATION_CREATION_STEPS.length - 1}
							<span
								class="hidden sm:block h-0.5 flex-1 mx-1 rounded-full mt-3.5
									{index < currentIdx ? 'bg-brand-600' : 'bg-slate-200 dark:bg-gray-700'}"
								aria-hidden="true"
							></span>
						{/if}
					</div>
					<div class="min-w-0 sm:mt-1">
						<p
							class="text-xs font-semibold truncate
								{isActive
								? 'text-brand-700 dark:text-brand-300'
								: isComplete
									? 'text-slate-700 dark:text-slate-300'
									: isReachable
										? 'text-slate-600 dark:text-slate-400'
										: 'text-slate-400 dark:text-slate-500'}"
							aria-current={isActive ? "step" : undefined}
						>
							{step.label}
						</p>
						{#if isActive}
							<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
								{step.description}
							</p>
						{/if}
					</div>
				</div>
			</li>
		{/each}
	</ol>
</nav>
