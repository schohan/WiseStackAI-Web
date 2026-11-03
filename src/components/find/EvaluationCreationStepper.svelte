<script lang="ts">
	import {
		EVALUATION_CREATION_STEPS,
		type EvaluationCreationStepId,
	} from "../../lib/find/evaluation-creation-steps";

	interface StepAccess {
		selectable: boolean;
		unlocked: boolean;
		reason: string | null;
	}

	interface Props {
		currentStep: EvaluationCreationStepId;
		/** Same order as EVALUATION_CREATION_STEPS. */
		access: StepAccess[];
		busy?: boolean;
		onselect: (step: EvaluationCreationStepId) => void;
	}

	let { currentStep, access, busy = false, onselect }: Props = $props();

</script>

<nav aria-label="New evaluation progress" class="mb-8" aria-busy={busy}>
	<ol class="flex flex-col gap-1 sm:flex-row sm:items-center">
		{#each EVALUATION_CREATION_STEPS as step, index (step.id)}
			{@const gate = access[index]}
			{@const isActive = step.id === currentStep}
			{@const isComplete =
				!isActive && index < EVALUATION_CREATION_STEPS.length - 1 && !!access[index + 1]?.unlocked}
			{@const canJump = !isActive && !busy && !!gate?.selectable}
			{@const locked = !isActive && !gate?.selectable}
			<li class="flex min-w-0 items-center {index < EVALUATION_CREATION_STEPS.length - 1 ? 'sm:flex-1' : ''}">
				<button
					type="button"
					class="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors
						focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600
						{canJump ? 'hover:bg-slate-100 dark:hover:bg-gray-800 cursor-pointer' : ''}
						{isActive ? 'cursor-default' : ''}
						{locked ? 'cursor-not-allowed' : ''}"
					aria-current={isActive ? "step" : undefined}
					aria-disabled={locked ? true : undefined}
					title={canJump ? `Go to ${step.label}` : locked ? (gate?.reason ?? undefined) : undefined}
					onclick={() => {
						if (canJump) onselect(step.id);
					}}
				>
					<span
						class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold
							{isActive
							? 'bg-brand-600 text-white'
							: isComplete
								? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
								: locked
									? 'bg-slate-100 text-slate-400 dark:bg-gray-800 dark:text-slate-500'
									: 'bg-slate-200 text-slate-700 dark:bg-gray-700 dark:text-slate-300'}"
						aria-hidden="true"
					>
						{isComplete ? "✓" : index + 1}
					</span>
					<span class="min-w-0">
						<span
							class="block truncate text-xs font-semibold
								{isActive
								? 'text-brand-700 dark:text-brand-300'
								: locked
									? 'text-slate-400 dark:text-slate-500'
									: 'text-slate-700 dark:text-slate-300'}"
						>
							{step.label}
						</span>
						{#if locked && gate?.reason}
							<span class="sr-only">. {gate.reason}</span>
						{/if}
					</span>
				</button>
				{#if index < EVALUATION_CREATION_STEPS.length - 1}
					<span
						class="mx-1 hidden h-px min-w-4 flex-1 sm:block
							{access[index + 1]?.unlocked ? 'bg-brand-600' : 'bg-slate-200 dark:bg-gray-700'}"
						aria-hidden="true"
					></span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>
